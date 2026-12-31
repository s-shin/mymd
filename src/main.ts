import './style.css';

import { createMarkdownEditor, type MarkdownEditorController } from './editor';
import { createQuickPicker } from './quick-picker';
import { createSourceView } from './source-view';
import {
  STORAGE_KEY,
  createNote,
  extractTitle,
  loadState,
  parseStoredState,
  pruneEmptyNotes,
  saveState,
  sortNotesByUpdatedAt,
  toSafeFilename,
} from './storage';
import type { AppState, EditorMode, Note, SaveStatus } from './types';

const AUTOSAVE_DELAY_MS = 400;

const isMac =
  typeof navigator !== 'undefined' &&
  /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);
const MOD_LABEL = isMac ? '⌘' : 'Ctrl+';

const ICON_CHEVRON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
const ICON_CODE = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`;
const ICON_EYE = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`;
const ICON_UPLOAD = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>`;
const ICON_DOWNLOAD = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`;

const appRoot = document.querySelector<HTMLDivElement>('#app');
if (!appRoot) {
  throw new Error('Root element #app not found');
}

appRoot.innerHTML = `
  <header class="app-header">
    <div class="header-left">
      <button
        id="note-title-btn"
        class="title-button"
        type="button"
        title="メモを切り替え (${MOD_LABEL}K)"
        aria-haspopup="dialog"
        aria-controls="quick-picker-dialog"
      >
        <span id="note-title-text" class="title-text">Untitled</span>
        <span class="title-chevron">${ICON_CHEVRON}</span>
        <kbd class="header-kbd">${MOD_LABEL}K</kbd>
      </button>
    </div>

    <div class="header-right">
      <span id="save-status" class="save-status is-saved" role="status" aria-live="polite">
        <span class="save-dot" aria-hidden="true"></span>
        <span id="save-status-text" class="save-status-text">保存済み</span>
      </span>

      <button
        id="mode-toggle-btn"
        class="header-btn"
        type="button"
        title="ソース表示に切り替え (${MOD_LABEL}E)"
        aria-pressed="false"
      >
        <span id="mode-toggle-icon" class="btn-icon">${ICON_CODE}</span>
        <span id="mode-toggle-label" class="btn-label">ソース</span>
      </button>

      <div class="header-divider" aria-hidden="true"></div>

      <button
        id="import-btn"
        class="header-icon-btn"
        type="button"
        title=".md / .txt をインポート"
        aria-label=".md または .txt ファイルをインポート"
      >
        ${ICON_UPLOAD}
      </button>
      <button
        id="export-btn"
        class="header-icon-btn"
        type="button"
        title="現在のメモを .md でエクスポート"
        aria-label="現在のメモを .md でエクスポート"
      >
        ${ICON_DOWNLOAD}
      </button>

      <input
        id="import-file-input"
        type="file"
        accept=".md,.txt,.markdown,text/markdown,text/plain"
        multiple
        hidden
      />
    </div>
  </header>

  <main class="editor-shell">
    <div id="rich-editor-container" class="editor-pane rich-pane"></div>
    <div id="source-editor-container" class="editor-pane source-pane" hidden></div>
  </main>

  <div id="drop-overlay" class="drop-overlay" hidden aria-hidden="true">
    <div class="drop-overlay-card">
      ${ICON_UPLOAD}
      <p>.md / .txt ファイルをドロップして新規メモとして取り込む</p>
    </div>
  </div>

  <div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
`;

const titleBtn = document.querySelector<HTMLButtonElement>('#note-title-btn')!;
const titleTextEl = document.querySelector<HTMLSpanElement>('#note-title-text')!;
const saveStatusEl = document.querySelector<HTMLSpanElement>('#save-status')!;
const saveStatusTextEl = document.querySelector<HTMLSpanElement>('#save-status-text')!;
const modeToggleBtn = document.querySelector<HTMLButtonElement>('#mode-toggle-btn')!;
const modeToggleIconEl = document.querySelector<HTMLSpanElement>('#mode-toggle-icon')!;
const modeToggleLabelEl = document.querySelector<HTMLSpanElement>('#mode-toggle-label')!;
const importBtn = document.querySelector<HTMLButtonElement>('#import-btn')!;
const exportBtn = document.querySelector<HTMLButtonElement>('#export-btn')!;
const fileInput = document.querySelector<HTMLInputElement>('#import-file-input')!;
const richContainer = document.querySelector<HTMLDivElement>('#rich-editor-container')!;
const sourceContainer = document.querySelector<HTMLDivElement>('#source-editor-container')!;
const dropOverlay = document.querySelector<HTMLDivElement>('#drop-overlay')!;
const toastEl = document.querySelector<HTMLDivElement>('#toast')!;

let state: AppState = loadState();
let mode: EditorMode = 'rich';
let saveTimer: number | null = null;
let toastTimer: number | null = null;
let hasUnsavedChanges = false;
let richEditor: MarkdownEditorController | null = null;

function getActiveNote(): Note {
  let note = state.notes.find((item) => item.id === state.activeNoteId);
  if (!note) {
    const sorted = sortNotesByUpdatedAt(state.notes);
    if (sorted.length > 0) {
      note = sorted[0];
      state.activeNoteId = note.id;
    } else {
      note = createNote('');
      state.notes = [note];
      state.activeNoteId = note.id;
    }
  }
  return note;
}

function setSaveStatus(status: SaveStatus, errorMessage?: string): void {
  saveStatusEl.classList.remove('is-saved', 'is-saving', 'is-error');
  saveStatusEl.classList.add(`is-${status}`);

  if (status === 'saving') {
    saveStatusTextEl.textContent = '保存中…';
    saveStatusEl.title = '変更をローカルに保存しています';
  } else if (status === 'error') {
    saveStatusTextEl.textContent = '保存エラー';
    saveStatusEl.title = errorMessage ?? 'localStorage への保存に失敗しました';
  } else {
    saveStatusTextEl.textContent = '保存済み';
    saveStatusEl.title = 'ブラウザのローカルストレージに保存済み';
  }
}

function showToast(message: string): void {
  toastEl.textContent = message;
  toastEl.hidden = false;
  toastEl.classList.add('is-visible');
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove('is-visible');
    toastTimer = window.setTimeout(() => {
      toastEl.hidden = true;
    }, 180);
  }, 2400);
}

function updateHeaderTitle(): void {
  const title = extractTitle(getActiveNote().content);
  titleTextEl.textContent = title;
  titleBtn.setAttribute('aria-label', `現在のメモ: ${title}（クリックして切り替え）`);
  document.title = title === 'Untitled' ? 'mymd' : `${title} — mymd`;
}

function persistNow(): void {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
  const result = saveState(state);
  if (result.ok) {
    hasUnsavedChanges = false;
    setSaveStatus('saved');
  } else {
    const reasonText =
      result.reason === 'quota'
        ? 'ブラウザの保存容量上限に達しました。不要なメモを削除するかエクスポートしてください。'
        : 'ブラウザのローカル保存に失敗しました。';
    setSaveStatus('error', reasonText);
    showToast(reasonText);
  }
}

function scheduleSave(): void {
  hasUnsavedChanges = true;
  setSaveStatus('saving');
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
  }
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    persistNow();
  }, AUTOSAVE_DELAY_MS);
}

function handleNoteContentChange(markdown: string): void {
  const active = getActiveNote();
  if (active.content === markdown) return;
  active.content = markdown;
  active.updatedAt = Date.now();
  updateHeaderTitle();
  scheduleSave();
}

const sourceView = createSourceView({
  container: sourceContainer,
  initialMarkdown: getActiveNote().content,
  onChange: handleNoteContentChange,
});

function focusActiveEditor(): void {
  if (mode === 'source') {
    sourceView.focus();
  } else {
    richEditor?.focus();
  }
}

function syncActiveNoteIntoViews(): void {
  const content = getActiveNote().content;
  sourceView.setValue(content);
  richEditor?.setMarkdown(content);
}

function switchToNote(noteId: string): void {
  if (saveTimer !== null) {
    persistNow();
  }
  if (noteId === state.activeNoteId) {
    focusActiveEditor();
    return;
  }

  const target = state.notes.find((note) => note.id === noteId);
  if (!target) return;

  state.notes = pruneEmptyNotes(state.notes, target.id);
  state.activeNoteId = target.id;

  syncActiveNoteIntoViews();
  updateHeaderTitle();
  persistNow();
  focusActiveEditor();
}

function createAndOpenNewNote(): void {
  if (saveTimer !== null) {
    persistNow();
  }
  const fresh = createNote('');
  state.notes = [fresh, ...pruneEmptyNotes(state.notes, fresh.id)];
  state.activeNoteId = fresh.id;

  syncActiveNoteIntoViews();
  updateHeaderTitle();
  persistNow();
  focusActiveEditor();
}

function deleteNoteById(noteId: string): void {
  const remaining = state.notes.filter((note) => note.id !== noteId);
  const wasActive = state.activeNoteId === noteId;

  if (remaining.length === 0) {
    const fresh = createNote('');
    state.notes = [fresh];
    state.activeNoteId = fresh.id;
    syncActiveNoteIntoViews();
    updateHeaderTitle();
    persistNow();
    return;
  }

  state.notes = remaining;
  if (wasActive) {
    const next = sortNotesByUpdatedAt(remaining)[0];
    state.activeNoteId = next.id;
    syncActiveNoteIntoViews();
    updateHeaderTitle();
  }
  persistNow();
}

function createNoteFromText(text: string): Note {
  const note = createNote(text);
  state.notes = [note, ...pruneEmptyNotes(state.notes, note.id)];
  state.activeNoteId = note.id;
  return note;
}

async function importFiles(files: FileList | File[]): Promise<void> {
  const list = Array.from(files);
  if (list.length === 0) return;

  if (saveTimer !== null) {
    persistNow();
  }

  const supported = list.filter((file) =>
    /\.(md|markdown|txt)$/i.test(file.name) ||
    file.type.startsWith('text/') ||
    file.type === ''
  );

  if (supported.length === 0) {
    showToast('.md または .txt ファイルを選択してください');
    return;
  }

  let importedCount = 0;
  for (const file of supported) {
    try {
      const text = await file.text();
      createNoteFromText(text);
      importedCount += 1;
    } catch {
      showToast(`${file.name} の読み込みに失敗しました`);
    }
  }

  if (importedCount > 0) {
    syncActiveNoteIntoViews();
    updateHeaderTitle();
    persistNow();
    focusActiveEditor();
    showToast(
      importedCount === 1
        ? `「${extractTitle(getActiveNote().content)}」を取り込みました`
        : `${importedCount} 件のメモを取り込みました`
    );
  }
}

function exportCurrentNote(): void {
  const active = getActiveNote();
  const title = extractTitle(active.content);
  const filename = `${toSafeFilename(title)}.md`;

  const blob = new Blob([active.content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  showToast(`${filename} をエクスポートしました`);
}

function updateModeButton(): void {
  const isSource = mode === 'source';
  modeToggleBtn.classList.toggle('is-active', isSource);
  modeToggleBtn.setAttribute('aria-pressed', String(isSource));
  modeToggleIconEl.innerHTML = isSource ? ICON_EYE : ICON_CODE;
  modeToggleLabelEl.textContent = isSource ? 'リッチ' : 'ソース';
  modeToggleBtn.title = isSource
    ? `リッチ表示に切り替え (${MOD_LABEL}E)`
    : `ソース表示に切り替え (${MOD_LABEL}E)`;
}

function toggleEditorMode(): void {
  if (mode === 'rich') {
    if (saveTimer !== null) {
      persistNow();
    }
    const currentMarkdown = getActiveNote().content;
    sourceView.setValue(currentMarkdown);
    mode = 'source';
    richEditor?.setVisible(false);
    sourceView.setVisible(true);
    updateModeButton();
    sourceView.focus();
  } else {
    if (sourceView.isDirty()) {
      const updated = sourceView.getValue();
      const active = getActiveNote();
      if (active.content !== updated) {
        active.content = updated;
        active.updatedAt = Date.now();
        updateHeaderTitle();
      }
      sourceView.markClean();
      richEditor?.setMarkdown(updated);
      persistNow();
    }
    mode = 'rich';
    sourceView.setVisible(false);
    richEditor?.setVisible(true);
    updateModeButton();
    richEditor?.focus();
  }
}

const quickPicker = createQuickPicker({
  getNotes: () => state.notes,
  getActiveNoteId: () => state.activeNoteId,
  onSelectNote: switchToNote,
  onCreateNote: createAndOpenNewNote,
  onDeleteNote: deleteNoteById,
  onClose: () => {
    window.requestAnimationFrame(() => focusActiveEditor());
  },
});

titleBtn.addEventListener('click', () => quickPicker.toggle());
modeToggleBtn.addEventListener('click', () => toggleEditorMode());
exportBtn.addEventListener('click', () => exportCurrentNote());
importBtn.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', () => {
  if (fileInput.files && fileInput.files.length > 0) {
    void importFiles(fileInput.files);
    fileInput.value = '';
  }
});

// Global keyboard shortcuts
window.addEventListener('keydown', (event) => {
  if (event.isComposing || event.altKey || event.shiftKey) return;
  const modPressed = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!modPressed) return;

  const key = event.key.toLowerCase();
  if (key === 'k') {
    event.preventDefault();
    quickPicker.toggle();
    return;
  }

  if (key === 'e') {
    event.preventDefault();
    if (!quickPicker.isOpen()) {
      toggleEditorMode();
    }
  }
});

// Drag & drop import across the entire window
let dragDepth = 0;

function hasFiles(event: DragEvent): boolean {
  return Boolean(event.dataTransfer?.types.includes('Files'));
}

function hideDropOverlay(): void {
  dragDepth = 0;
  dropOverlay.hidden = true;
}

window.addEventListener('dragenter', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth += 1;
  dropOverlay.hidden = false;
});

window.addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy';
  }
});

window.addEventListener('dragleave', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) {
    hideDropOverlay();
  }
});

window.addEventListener('drop', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  hideDropOverlay();
  if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
    void importFiles(event.dataTransfer.files);
  }
});

// Flush pending changes before leaving or backgrounding
window.addEventListener('beforeunload', () => {
  if (hasUnsavedChanges || saveTimer !== null) {
    persistNow();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && (hasUnsavedChanges || saveTimer !== null)) {
    persistNow();
  }
});

// Sync note updates made in other tabs when local buffer is clean
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY || hasUnsavedChanges || saveTimer !== null) return;
  const external = parseStoredState(event.newValue);
  if (!external) return;

  const currentId = state.activeNoteId;
  const previousContent = getActiveNote().content;
  state.notes = external.notes;

  const matching = state.notes.find((note) => note.id === currentId);
  if (!matching) {
    state.activeNoteId = external.activeNoteId;
    syncActiveNoteIntoViews();
    updateHeaderTitle();
  } else if (matching.content !== previousContent) {
    syncActiveNoteIntoViews();
    updateHeaderTitle();
  }
  quickPicker.refresh();
});

// Initial render & Milkdown mount
updateHeaderTitle();
updateModeButton();
setSaveStatus('saved');

void createMarkdownEditor({
  container: richContainer,
  initialMarkdown: getActiveNote().content,
  onChange: handleNoteContentChange,
})
  .then((controller) => {
    richEditor = controller;
    richEditor.setVisible(mode === 'rich');
    if (mode === 'rich') {
      richEditor.focus();
    }
  })
  .catch((error: unknown) => {
    console.error('Failed to initialize Milkdown editor:', error);
    // Fallback gracefully to source view if Milkdown fails to initialize
    mode = 'source';
    richContainer.hidden = true;
    sourceView.setVisible(true);
    updateModeButton();
    showToast('リッチエディタの初期化に失敗したためソース表示に切り替えました');
  });
