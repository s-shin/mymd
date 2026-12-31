export type Note = {
  id: string;
  content: string; // Markdown 文字列
  updatedAt: number; // Unix timestamp (ms)
};

export type AppState = {
  activeNoteId: string;
  notes: Note[];
};

export type EditorMode = 'rich' | 'source';

export type SaveStatus = 'saved' | 'saving' | 'error';

export type SaveResult =
  | { ok: true }
  | { ok: false; reason: 'quota' | 'unknown'; error: unknown };
