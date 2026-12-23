import type { NoteComment, NoteEntry, RatingValue, SheetStatus } from '../types/notes';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    code?: string;
  } & T;

  if (!response.ok || payload.ok === false) {
    throw new ApiError(
      payload.error || `Request failed (${response.status})`,
      response.status,
      payload.code
    );
  }

  return payload;
}

export async function unlockApp(passcode: string): Promise<{ token: string; expiresAt: number }> {
  return requestJson<{ token: string; expiresAt: number }>('/api/unlock', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
}

export async function lockApp(token: string): Promise<void> {
  await requestJson('/api/lock', { method: 'POST' }, token);
}

export async function getSheetStatus(token: string): Promise<SheetStatus> {
  const data = await requestJson<{ status: SheetStatus }>('/api/sheet/status', {}, token);
  return data.status;
}

export async function fetchNotes(token: string): Promise<NoteEntry[]> {
  const data = await requestJson<{ notes: NoteEntry[] }>('/api/notes', {}, token);
  return data.notes;
}

export interface NoteInput {
  title: string;
  content: string;
  rating: RatingValue;
  comment: string;
}

export async function createNote(token: string, input: NoteInput): Promise<NoteEntry> {
  const data = await requestJson<{ note: NoteEntry }>(
    '/api/notes',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    token
  );
  return data.note;
}

export async function updateNote(
  token: string,
  id: string,
  input: NoteInput
): Promise<NoteEntry> {
  const data = await requestJson<{ note: NoteEntry }>(
    `/api/notes/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    },
    token
  );
  return data.note;
}

export async function deleteNote(token: string, id: string): Promise<void> {
  await requestJson(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' }, token);
}

export async function addNoteComment(
  token: string,
  noteId: string,
  text: string
): Promise<{ comment: NoteComment; updatedAt: string }> {
  return requestJson<{ comment: NoteComment; updatedAt: string }>(
    `/api/notes/${encodeURIComponent(noteId)}/comments`,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    },
    token
  );
}

export async function deleteNoteComment(
  token: string,
  noteId: string,
  commentId: string
): Promise<void> {
  await requestJson(
    `/api/notes/${encodeURIComponent(noteId)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'DELETE' },
    token
  );
}
