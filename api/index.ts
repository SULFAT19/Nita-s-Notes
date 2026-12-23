import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';

dotenv.config();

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

// Best-effort in-memory revocation list and rate limiter for warm serverless instances.
const revokedTokens = new Map<string, number>();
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

function getSessionSigningKey(): Buffer {
  const explicitSecret = (process.env.SESSION_SECRET || '').trim();
  if (explicitSecret.length > 0) {
    return crypto.createHash('sha256').update(`session-secret:${explicitSecret}`, 'utf8').digest();
  }
  // Derive a consistent key per configured passcode so stateless tokens stay valid
  // across serverless instances on Vercel and automatically invalidate when APP_PASSCODE changes.
  return crypto
    .createHash('sha256')
    .update(`nitas-notes-session-v1:${getExpectedPasscode()}`, 'utf8')
    .digest();
}

function signPayload(payloadB64: string): Buffer {
  return crypto.createHmac('sha256', getSessionSigningKey()).update(payloadB64, 'utf8').digest();
}

function createSessionToken(now: number): { token: string; expiresAt: number } {
  const expiresAt = now + SESSION_TTL_MS;
  const payload = {
    iat: now,
    exp: expiresAt,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signatureB64 = signPayload(payloadB64).toString('base64url');
  return {
    token: `${payloadB64}.${signatureB64}`,
    expiresAt,
  };
}

function verifySessionToken(token: string): boolean {
  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0 || dotIndex !== token.lastIndexOf('.')) {
    return false;
  }

  const payloadB64 = token.slice(0, dotIndex);
  const signatureB64 = token.slice(dotIndex + 1);
  if (!payloadB64 || !signatureB64) {
    return false;
  }

  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(signatureB64, 'base64url');
  } catch {
    return false;
  }

  const expectedSig = signPayload(payloadB64);
  if (providedSig.length !== expectedSig.length) {
    return false;
  }
  if (!crypto.timingSafeEqual(providedSig, expectedSig)) {
    return false;
  }

  let parsed: { exp?: unknown };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      exp?: unknown;
    };
  } catch {
    return false;
  }

  if (typeof parsed.exp !== 'number' || !Number.isFinite(parsed.exp) || parsed.exp <= Date.now()) {
    return false;
  }

  const digest = hashToken(token);
  const revokedUntil = revokedTokens.get(digest);
  if (revokedUntil && revokedUntil > Date.now()) {
    return false;
  }

  return true;
}

function cleanupMemoryCaches(now: number): void {
  for (const [digest, expiresAt] of revokedTokens.entries()) {
    if (expiresAt <= now) {
      revokedTokens.delete(digest);
    }
  }
  for (const [key, entry] of unlockAttempts.entries()) {
    if (entry.resetAt <= now) {
      unlockAttempts.delete(key);
    }
  }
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

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return '';
  return auth.slice(7).trim();
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  cleanupMemoryCaches(Date.now());
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Passcode verification required.' });
    return;
  }
  if (!verifySessionToken(token)) {
    res.status(401).json({ ok: false, error: 'Session expired. Please enter your passcode again.' });
    return;
  }
  next();
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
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

export const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.post('/api/unlock', (req: Request, res: Response) => {
  const now = Date.now();
  cleanupMemoryCaches(now);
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
  const { token, expiresAt } = createSessionToken(now);
  res.json({ ok: true, token, expiresAt });
});

app.post('/api/lock', requireAuth, (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (token) {
    revokedTokens.set(hashToken(token), Date.now() + SESSION_TTL_MS);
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

export default app;
