import type { AppState, Note, SaveResult } from './types';

export const STORAGE_KEY = 'mymd:state:v1';

const WELCOME_NOTE_CONTENT = `# mymd へようこそ

ブラウザで開いてすぐ書き始められる、ローカル自動保存対応の最小 Markdown エディタです。

## ショートカット

- \`Cmd/Ctrl + K\` — クイックピッカーを開く（検索・切替・新規作成・削除）
- \`Cmd/Ctrl + E\` — リッチ表示 ⇄ ソース表示（Markdown 原文）を切替
- \`Esc\` — モーダルを閉じる

## 基本操作

- **タイトル**は本文の最初の非空行から自動で抽出されます
- 入力内容はブラウザの \`localStorage\` に自動保存されます
- \`.md\` / \`.txt\` ファイルは右上のボタン、または画面へのドラッグ＆ドロップで取り込めます

## チェックリスト例

- [x] エディタを開く
- [ ] このメモを編集するか、新しいメモを作成して書き始める
`;

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createNote(content = '', updatedAt = Date.now()): Note {
  return {
    id: generateId(),
    content,
    updatedAt,
  };
}

export function createInitialState(): AppState {
  const welcome = createNote(WELCOME_NOTE_CONTENT);
  return {
    activeNoteId: welcome.id,
    notes: [welcome],
  };
}

function isValidNote(value: unknown): value is Note {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.content === 'string' &&
    typeof candidate.updatedAt === 'number' &&
    Number.isFinite(candidate.updatedAt)
  );
}

export function parseStoredState(raw: string | null): AppState | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const candidate = parsed as Record<string, unknown>;
    if (!Array.isArray(candidate.notes)) return null;

    const notes = candidate.notes.filter(isValidNote);
    if (notes.length === 0) return null;

    const activeNoteId =
      typeof candidate.activeNoteId === 'string' &&
      notes.some((note) => note.id === candidate.activeNoteId)
        ? candidate.activeNoteId
        : sortNotesByUpdatedAt(notes)[0].id;

    return { activeNoteId, notes };
  } catch {
    return null;
  }
}

export function loadState(): AppState {
  try {
    const parsed = parseStoredState(window.localStorage.getItem(STORAGE_KEY));
    if (parsed) return parsed;
  } catch {
    // Fallback to fresh welcome note when storage is unavailable
  }
  const initial = createInitialState();
  saveState(initial);
  return initial;
}

export function saveState(state: AppState): SaveResult {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (error) {
    const isQuota =
      error instanceof DOMException &&
      (error.name === 'QuotaExceededError' ||
        error.name === 'NS_ERROR_DOM_QUOTA_REACHED');
    return { ok: false, reason: isQuota ? 'quota' : 'unknown', error };
  }
}

export function sortNotesByUpdatedAt(notes: readonly Note[]): Note[] {
  return [...notes].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function isNoteEmpty(note: Pick<Note, 'content'>): boolean {
  return note.content.trim().length === 0;
}

/**
 * Remove empty notes except the currently active one to prevent clutter.
 */
export function pruneEmptyNotes(notes: readonly Note[], keepNoteId: string): Note[] {
  return notes.filter((note) => note.id === keepNoteId || !isNoteEmpty(note));
}

function stripInlineMarkdown(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim();
}

export function extractTitle(content: string): string {
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Strip leading markdown block markers (headings, quotes, lists, task boxes)
    let line = trimmed
      .replace(/^#{1,6}\s+/, '')
      .replace(/^(?:>\s*)+/, '')
      .replace(/^(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/, '');

    // Ignore pure horizontal rules / fence markers as titles
    if (/^(?:[-*_]\s*){3,}$/.test(line) || /^`{3,}/.test(line) || /^~{3,}/.test(line)) {
      continue;
    }

    line = stripInlineMarkdown(line).replace(/\s+#+\s*$/, '').trim();
    if (line.length > 0) {
      return line.length > 80 ? `${line.slice(0, 80)}…` : line;
    }
  }
  return 'Untitled';
}

export function extractExcerpt(content: string): string {
  const lines = content.split(/\r?\n/);
  let skippedFirst = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (/^(?:[-*_]\s*){3,}$/.test(trimmed) || /^`{3,}/.test(trimmed) || /^~{3,}/.test(trimmed)) {
      continue;
    }
    if (!skippedFirst) {
      skippedFirst = true;
      continue;
    }
    const cleaned = stripInlineMarkdown(
      trimmed
        .replace(/^#{1,6}\s+/, '')
        .replace(/^(?:>\s*)+/, '')
        .replace(/^(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/, '')
    );
    if (cleaned.length > 0) {
      return cleaned.length > 72 ? `${cleaned.slice(0, 72)}…` : cleaned;
    }
  }
  return '';
}

export function toSafeFilename(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s-]+|[.\s-]+$/g, '')
    .slice(0, 80);
  return cleaned || 'untitled';
}

export function formatTimestamp(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const diffMin = Math.floor(diffMs / 60_000);

  if (diffMs >= 0 && diffMin < 1) return 'たった今';
  if (diffMs >= 0 && diffMin < 60) return `${diffMin}分前`;

  const date = new Date(timestamp);
  const now = new Date();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');

  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) return `今日 ${hh}:${mm}`;

  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return y === now.getFullYear() ? `${m}/${d} ${hh}:${mm}` : `${y}/${m}/${d}`;
}
