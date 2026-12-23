import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const UNLOCK_WINDOW_MS = 60 * 1000;
const UNLOCK_MAX_ATTEMPTS = 10;
const APPS_SCRIPT_TIMEOUT_MS = 15000;
const ALLOWED_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

const DEFAULT_PASSCODE = ['4', '8', '5', '8', '3', '1'].join('');
const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzzWsFGNzX2eJKaSnEDPXn0NnvcRJJIZnXZehV_WWXL8k5idq9TxSmd9uK7-nL7kpGX/exec';

const sessions = new Map<string, number>();
const unlockAttempts = new Map<string, { count: number; resetAt: number }>();

function hashString(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function getExpectedPasscode(): string {
  const fromEnv = (process.env.APP_PASSCODE || '').trim();
  return fromEnv.length > 0 ? fromEnv : DEFAULT_PASSCODE;
}

function getConfiguredSheetUrl(): string {
  const fromEnv = (process.env.APPS_SCRIPT_URL || '').trim();
  return fromEnv || DEFAULT_APPS_SCRIPT_URL;
}

function validateAppsScriptUrl(rawUrl: string, requireExecPath: boolean): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Please paste your Google Apps Script Web App URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('The URL format is invalid. Please paste a full https:// URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS Google Apps Script URLs are allowed.');
  }

  if (!ALLOWED_SCRIPT_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      'URL must point to script.google.com (your deployed Apps Script Web App).'
    );
  }

  if (requireExecPath) {
    if (parsed.hostname.toLowerCase() !== 'script.google.com') {
      throw new Error('Please use the main Web App URL from script.google.com.');
    }
    if (!parsed.pathname.startsWith('/macros/s/')) {
      throw new Error(
        'URL should look like https://script.google.com/macros/s/.../exec.'
      );
    }
    if (parsed.pathname.endsWith('/dev')) {
      throw new Error(
        'Use the deployed /exec URL rather than the temporary /dev test URL.'
      );
    }
  }

  return parsed;
}

function isAllowedRedirectUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Blocked unsafe redirect protocol from Apps Script.');
  }
  if (!ALLOWED_SCRIPT_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error('Blocked unexpected redirect destination from Apps Script.');
  }
  return parsed;
}

async function callAppsScript(
  targetUrl: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const initialUrl = validateAppsScriptUrl(targetUrl, true);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), APPS_SCRIPT_TIMEOUT_MS);

  try {
    let currentUrl = initialUrl.toString();
    let method: 'POST' | 'GET' = 'POST';
    let body: string | undefined = JSON.stringify(payload);
    let response: globalThis.Response | null = null;

    for (let hop = 0; hop < 6; hop += 1) {
      response = await fetch(currentUrl, {
        method,
        headers:
          method === 'POST'
            ? {
                'Content-Type': 'text/plain;charset=utf-8',
                Accept: 'application/json',
              }
            : {
                Accept: 'application/json',
              },
        body: method === 'POST' ? body : undefined,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get('location')
      ) {
        const nextLocation = response.headers.get('location') || '';
        const resolved = new URL(nextLocation, currentUrl).toString();
        const checked = isAllowedRedirectUrl(resolved);
        currentUrl = checked.toString();
        method = 'GET';
        body = undefined;
        continue;
      }
      break;
    }

    if (!response) {
      throw new Error('No response received from Google Apps Script.');
    }

    const rawText = await response.text();
    const trimmed = rawText.trim();

    if (!response.ok) {
      throw new Error(
        `Google Apps Script returned HTTP ${response.status}. Verify the Web App is deployed with access set to "Anyone".`
      );
    }

    if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
      throw new Error(
        'Google returned a web page instead of JSON. Make sure your Web App deployment has "Who has access" set to "Anyone" and use the latest /exec URL.'
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      throw new Error(
        'Unexpected response from Google Apps Script. Confirm Code.gs matches the template and redeploy.'
      );
    }

    if (parsed.ok === false) {
      throw new Error(
        typeof parsed.error === 'string' && parsed.error
          ? parsed.error
          : 'Google Apps Script reported an error.'
      );
    }

    return parsed;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        'Connection to Google Sheets timed out. Please try again in a moment.'
      );
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

function cleanExpiredSessions(): void {
  const now = Date.now();
  for (const [digest, expiresAt] of sessions.entries()) {
    if (expiresAt <= now) {
      sessions.delete(digest);
    }
  }
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  cleanExpiredSessions();
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Passcode verification required.' });
    return;
  }
  const digest = hashToken(token);
  const expiresAt = sessions.get(digest);
  if (!expiresAt || expiresAt <= Date.now()) {
    sessions.delete(digest);
    res.status(401).json({ ok: false, error: 'Session expired. Please enter your passcode again.' });
    return;
  }
  next();
}

function getClientKey(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function normalizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function normalizeId(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 120) return '';
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return '';
  return trimmed;
}

function normalizeRating(value: unknown): number {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > 5) {
    throw new Error('Rating must be a whole number between 1 and 5.');
  }
  return num;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.post('/api/unlock', (req: Request, res: Response) => {
    const now = Date.now();
    const clientKey = getClientKey(req);
    const attempt = unlockAttempts.get(clientKey);

    if (attempt && attempt.resetAt > now && attempt.count >= UNLOCK_MAX_ATTEMPTS) {
      const retryAfter = Math.ceil((attempt.resetAt - now) / 1000);
      res.status(429).json({
        ok: false,
        error: `Too many incorrect attempts. Please wait ${retryAfter} seconds before trying again.`,
      });
      return;
    }

    const submitted = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    const expected = getExpectedPasscode();
    const match =
      submitted.length > 0 &&
      crypto.timingSafeEqual(hashString(submitted), hashString(expected));

    if (!match) {
      if (!attempt || attempt.resetAt <= now) {
        unlockAttempts.set(clientKey, { count: 1, resetAt: now + UNLOCK_WINDOW_MS });
      } else {
        attempt.count += 1;
      }
      res.status(401).json({
        ok: false,
        error: 'Incorrect passcode. Please try again.',
      });
      return;
    }

    unlockAttempts.delete(clientKey);
    cleanExpiredSessions();
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = now + SESSION_TTL_MS;
    sessions.set(hashToken(token), expiresAt);

    res.json({ ok: true, token, expiresAt });
  });

  app.post('/api/lock', requireAuth, (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      sessions.delete(hashToken(token));
    }
    res.json({ ok: true });
  });

  app.get('/api/session', requireAuth, (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/sheet/status', requireAuth, async (_req: Request, res: Response) => {
    const url = getConfiguredSheetUrl();
    try {
      const result = await callAppsScript(url, { action: 'ping' });
      res.json({
        ok: true,
        status: {
          connected: true,
          spreadsheetName:
            typeof result.spreadsheetName === 'string' ? result.spreadsheetName : 'Google Sheet',
          noteCount: typeof result.noteCount === 'number' ? result.noteCount : 0,
        },
      });
    } catch (err) {
      res.json({
        ok: true,
        status: {
          connected: false,
          lastError: err instanceof Error ? err.message : 'Unable to reach Google Sheet.',
        },
      });
    }
  });

  app.get('/api/notes', requireAuth, async (_req: Request, res: Response) => {
    const url = getConfiguredSheetUrl();

    try {
      const result = await callAppsScript(url, { action: 'list' });
      const notes = Array.isArray(result.notes) ? result.notes : [];
      res.json({ ok: true, notes });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load notes from Google Sheets.',
      });
    }
  });

  app.post('/api/notes', requireAuth, async (req: Request, res: Response) => {
    const url = getConfiguredSheetUrl();

    try {
      const title = normalizeString(req.body?.title, 200);
      const content = normalizeString(req.body?.content, 15000);
      const comment = normalizeString(req.body?.comment, 4000);
      const rating = normalizeRating(req.body?.rating);

      if (!title) {
        res.status(400).json({ ok: false, error: 'Please enter a title for your note.' });
        return;
      }
      if (!content) {
        res.status(400).json({ ok: false, error: 'Please write something in your note.' });
        return;
      }

      const result = await callAppsScript(url, {
        action: 'create',
        title,
        content,
        rating,
        comment,
      });

      res.status(201).json({ ok: true, note: result.note });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save note to Google Sheets.',
      });
    }
  });

  app.put('/api/notes/:id', requireAuth, async (req: Request, res: Response) => {
    const url = getConfiguredSheetUrl();

    try {
      const id = normalizeId(req.params.id);
      if (!id) {
        res.status(400).json({ ok: false, error: 'Invalid note ID.' });
        return;
      }

      const title = normalizeString(req.body?.title, 200);
      const content = normalizeString(req.body?.content, 15000);
      const comment = normalizeString(req.body?.comment, 4000);
      const rating = normalizeRating(req.body?.rating);

      if (!title) {
        res.status(400).json({ ok: false, error: 'Please enter a title for your note.' });
        return;
      }
      if (!content) {
        res.status(400).json({ ok: false, error: 'Please write something in your note.' });
        return;
      }

      const result = await callAppsScript(url, {
        action: 'update',
        id,
        title,
        content,
        rating,
        comment,
      });

      res.json({ ok: true, note: result.note });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to update note in Google Sheets.',
      });
    }
  });

  app.delete('/api/notes/:id', requireAuth, async (req: Request, res: Response) => {
    const url = getConfiguredSheetUrl();

    try {
      const id = normalizeId(req.params.id);
      if (!id) {
        res.status(400).json({ ok: false, error: 'Invalid note ID.' });
        return;
      }

      await callAppsScript(url, { action: 'delete', id });
      res.json({ ok: true, id });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to delete note from Google Sheets.',
      });
    }
  });

  app.post('/api/notes/:id/comments', requireAuth, async (req: Request, res: Response) => {
    const url = getConfiguredSheetUrl();

    try {
      const noteId = normalizeId(req.params.id);
      if (!noteId) {
        res.status(400).json({ ok: false, error: 'Invalid note ID.' });
        return;
      }
      const text = normalizeString(req.body?.text, 2000);
      if (!text) {
        res.status(400).json({ ok: false, error: 'Please enter a comment.' });
        return;
      }

      const result = await callAppsScript(url, {
        action: 'addComment',
        noteId,
        text,
      });
      res.status(201).json({
        ok: true,
        comment: result.comment,
        updatedAt: result.updatedAt,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save comment.',
      });
    }
  });

  app.delete(
    '/api/notes/:id/comments/:commentId',
    requireAuth,
    async (req: Request, res: Response) => {
      const url = getConfiguredSheetUrl();

      try {
        const commentId = normalizeId(req.params.commentId);
        if (!commentId) {
          res.status(400).json({ ok: false, error: 'Invalid comment ID.' });
          return;
        }
        await callAppsScript(url, { action: 'deleteComment', commentId });
        res.json({ ok: true, commentId });
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to delete comment.',
        });
      }
    }
  );

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nita's Notes running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
