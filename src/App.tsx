import {
  createEffect,
  createMemo,
  createSignal,
  createStore,
  flush,
  onSettled,
  snapshot,
} from 'solid-js';
import { DropOverlay } from './components/DropOverlay';
import { Header } from './components/Header';
import { QuickPicker } from './components/QuickPicker';
import { Toast } from './components/Toast';
import { createMarkdownEditor, type MarkdownEditorController } from './editor';
import { createSourceView, type SourceViewController } from './source-view';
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

function hasFiles(event: DragEvent): boolean {
  return Boolean(event.dataTransfer?.types.includes('Files'));
}

export function App() {
  const [state, setState] = createStore<AppState>(loadState());
  const [mode, setMode] = createSignal<EditorMode>('rich');
  const [saveStatus, setSaveStatus] = createSignal<SaveStatus>('saved');
  const [saveError, setSaveError] = createSignal('');
  const [pickerOpen, setPickerOpen] = createSignal(false);
  const [dragActive, setDragActive] = createSignal(false);
  const [toastMessage, setToastMessage] = createSignal('');
  const [toastVisible, setToastVisible] = createSignal(false);

  let richContainerEl: HTMLDivElement | undefined;
  let sourceContainerEl: HTMLDivElement | undefined;
  let fileInputEl: HTMLInputElement | undefined;

  let richEditor: MarkdownEditorController | null = null;
  let sourceView: SourceViewController | null = null;
  let saveTimer: number | null = null;
  let toastTimer: number | null = null;
  let toastHideTimer: number | null = null;
  let hasUnsavedChanges = false;
  let dragDepth = 0;

  const activeNote = createMemo<Note>(() => {
    const found = state.notes.find((note) => note.id === state.activeNoteId);
    if (found) return found;
    const sorted = sortNotesByUpdatedAt(state.notes);
    return sorted[0] ?? createNote('');
  });

  const activeTitle = createMemo(() => extractTitle(activeNote().content));

  // Keep browser tab title synced with the active note's derived title
  createEffect(
    () => activeTitle(),
    (title) => {
      document.title = title === 'Untitled' ? 'mymd' : `${title} — mymd`;
    }
  );

  // Reflect active editor mode into the imperative editor wrappers
  createEffect(
    () => mode(),
    (currentMode) => {
      richEditor?.setVisible(currentMode === 'rich');
      sourceView?.setVisible(currentMode === 'source');
    }
  );

  function showToast(message: string): void {
    setToastMessage(message);
    setToastVisible(true);
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    if (toastHideTimer !== null) window.clearTimeout(toastHideTimer);

    toastTimer = window.setTimeout(() => {
      setToastVisible(false);
      toastHideTimer = window.setTimeout(() => {
        setToastMessage('');
      }, 180);
    }, 2400);
  }

  function persistNow(): void {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    flush();
    const result = saveState(snapshot(state));
    if (result.ok) {
      hasUnsavedChanges = false;
      setSaveStatus('saved');
      setSaveError('');
    } else {
      const reasonText =
        result.reason === 'quota'
          ? 'ブラウザの保存容量上限に達しました。不要なメモを削除するかエクスポートしてください。'
          : 'ブラウザのローカル保存に失敗しました。';
      setSaveStatus('error');
      setSaveError(reasonText);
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
    const currentId = state.activeNoteId;
    const current = state.notes.find((note) => note.id === currentId);
    if (!current || current.content === markdown) return;

    const updatedAt = Date.now();
    setState((draft) => {
      const target = draft.notes.find((note) => note.id === currentId);
      if (!target) return;
      target.content = markdown;
      target.updatedAt = updatedAt;
    });
    scheduleSave();
  }

  function focusActiveEditor(): void {
    if (mode() === 'source') {
      sourceView?.focus();
    } else {
      richEditor?.focus();
    }
  }

  function syncViewsWithContent(content: string): void {
    sourceView?.setValue(content);
    richEditor?.setMarkdown(content);
  }

  function flushPendingSave(): void {
    if (saveTimer !== null) {
      persistNow();
    }
  }

  function switchToNote(noteId: string): void {
    flushPendingSave();
    if (noteId === state.activeNoteId) {
      window.requestAnimationFrame(() => focusActiveEditor());
      return;
    }

    const target = state.notes.find((note) => note.id === noteId);
    if (!target) return;
    const targetContent = target.content;
    const nextNotes = pruneEmptyNotes(snapshot(state.notes), noteId);

    setState((draft) => {
      draft.notes = nextNotes;
      draft.activeNoteId = noteId;
    });

    syncViewsWithContent(targetContent);
    persistNow();
    window.requestAnimationFrame(() => focusActiveEditor());
  }

  function createAndOpenNewNote(): void {
    flushPendingSave();
    const fresh = createNote('');
    const nextNotes = [fresh, ...pruneEmptyNotes(snapshot(state.notes), fresh.id)];

    setState((draft) => {
      draft.notes = nextNotes;
      draft.activeNoteId = fresh.id;
    });

    syncViewsWithContent('');
    persistNow();
    window.requestAnimationFrame(() => focusActiveEditor());
  }

  function deleteNoteById(noteId: string): void {
    const remaining = snapshot(state.notes).filter((note) => note.id !== noteId);
    const wasActive = state.activeNoteId === noteId;

    if (remaining.length === 0) {
      const fresh = createNote('');
      setState((draft) => {
        draft.notes = [fresh];
        draft.activeNoteId = fresh.id;
      });
      syncViewsWithContent('');
      persistNow();
      return;
    }

    let nextActiveContent: string | null = null;
    setState((draft) => {
      draft.notes = remaining;
      if (wasActive) {
        const next = sortNotesByUpdatedAt(remaining)[0];
        draft.activeNoteId = next.id;
        nextActiveContent = next.content;
      }
    });

    if (nextActiveContent !== null) {
      syncViewsWithContent(nextActiveContent);
    }
    persistNow();
  }

  async function importFiles(files: FileList | File[]): Promise<void> {
    const list = Array.from(files);
    if (list.length === 0) return;

    flushPendingSave();

    const supported = list.filter(
      (file) =>
        /\.(md|markdown|txt)$/i.test(file.name) ||
        file.type.startsWith('text/') ||
        file.type === ''
    );

    if (supported.length === 0) {
      showToast('.md または .txt ファイルを選択してください');
      return;
    }

    const importedNotes: Note[] = [];
    for (const file of supported) {
      try {
        const text = await file.text();
        importedNotes.push(createNote(text));
      } catch {
        showToast(`${file.name} の読み込みに失敗しました`);
      }
    }

    if (importedNotes.length === 0) return;

    const latest = importedNotes[importedNotes.length - 1];
    const existing = pruneEmptyNotes(snapshot(state.notes), latest.id);
    const nextNotes = [...importedNotes.slice().reverse(), ...existing];

    setState((draft) => {
      draft.notes = nextNotes;
      draft.activeNoteId = latest.id;
    });

    syncViewsWithContent(latest.content);
    persistNow();
    window.requestAnimationFrame(() => focusActiveEditor());
    showToast(
      importedNotes.length === 1
        ? `「${extractTitle(latest.content)}」を取り込みました`
        : `${importedNotes.length} 件のメモを取り込みました`
    );
  }

  function exportCurrentNote(): void {
    const current = activeNote();
    const filename = `${toSafeFilename(extractTitle(current.content))}.md`;

    const blob = new Blob([current.content], {
      type: 'text/markdown;charset=utf-8',
    });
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

  function toggleEditorMode(): void {
    if (mode() === 'rich') {
      flushPendingSave();
      const currentMarkdown = activeNote().content;
      sourceView?.setValue(currentMarkdown);
      setMode('source');
      window.requestAnimationFrame(() => sourceView?.focus());
      return;
    }

    if (sourceView?.isDirty()) {
      const updated = sourceView.getValue();
      const currentId = state.activeNoteId;
      const updatedAt = Date.now();
      setState((draft) => {
        const target = draft.notes.find((note) => note.id === currentId);
        if (target && target.content !== updated) {
          target.content = updated;
          target.updatedAt = updatedAt;
        }
      });
      sourceView.markClean();
      richEditor?.setMarkdown(updated);
      persistNow();
    }

    setMode('rich');
    window.requestAnimationFrame(() => richEditor?.focus());
  }

  function openPicker(): void {
    setPickerOpen(true);
  }

  function closePicker(): void {
    setPickerOpen(false);
    window.requestAnimationFrame(() => focusActiveEditor());
  }

  function togglePicker(): void {
    if (pickerOpen()) {
      closePicker();
    } else {
      openPicker();
    }
  }

  onSettled(() => {
    let disposed = false;

    if (sourceContainerEl) {
      sourceView = createSourceView({
        container: sourceContainerEl,
        initialMarkdown: activeNote().content,
        onChange: handleNoteContentChange,
      });
      sourceView.setVisible(mode() === 'source');
    }

    if (richContainerEl) {
      void createMarkdownEditor({
        container: richContainerEl,
        initialMarkdown: activeNote().content,
        onChange: handleNoteContentChange,
      })
        .then((controller) => {
          if (disposed) {
            void controller.destroy();
            return;
          }
          richEditor = controller;
          richEditor.setVisible(mode() === 'rich');
          if (mode() === 'rich') {
            richEditor.focus();
          }
        })
        .catch((error: unknown) => {
          console.error('Failed to initialize Milkdown editor:', error);
          setMode('source');
          if (richContainerEl) richContainerEl.hidden = true;
          sourceView?.setVisible(true);
          showToast(
            'リッチエディタの初期化に失敗したためソース表示に切り替えました'
          );
        });
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.altKey || event.shiftKey) return;
      const modPressed = isMac
        ? event.metaKey && !event.ctrlKey
        : event.ctrlKey && !event.metaKey;
      if (!modPressed) return;

      const key = event.key.toLowerCase();
      if (key === 'k') {
        event.preventDefault();
        togglePicker();
        return;
      }
      if (key === 'e') {
        event.preventDefault();
        if (!pickerOpen()) {
          toggleEditorMode();
        }
      }
    };

    const hideDropOverlay = () => {
      dragDepth = 0;
      setDragActive(false);
    };

    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth += 1;
      setDragActive(true);
    };

    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        hideDropOverlay();
      }
    };

    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      hideDropOverlay();
      if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
        void importFiles(event.dataTransfer.files);
      }
    };

    const onBeforeUnload = () => {
      if (hasUnsavedChanges || saveTimer !== null) {
        persistNow();
      }
    };

    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'hidden' &&
        (hasUnsavedChanges || saveTimer !== null)
      ) {
        persistNow();
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || hasUnsavedChanges || saveTimer !== null) {
        return;
      }
      const external = parseStoredState(event.newValue);
      if (!external) return;

      const currentId = state.activeNoteId;
      const previousContent = activeNote().content;
      const matching = external.notes.find((note) => note.id === currentId);

      setState((draft) => {
        draft.notes = external.notes;
        if (!matching) {
          draft.activeNoteId = external.activeNoteId;
        }
      });

      if (!matching) {
        const next =
          external.notes.find((note) => note.id === external.activeNoteId) ??
          external.notes[0];
        if (next) syncViewsWithContent(next.content);
      } else if (matching.content !== previousContent) {
        syncViewsWithContent(matching.content);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('storage', onStorage);

    return () => {
      disposed = true;
      if (saveTimer !== null) window.clearTimeout(saveTimer);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      if (toastHideTimer !== null) window.clearTimeout(toastHideTimer);

      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('storage', onStorage);

      const editorToDestroy = richEditor;
      richEditor = null;
      if (editorToDestroy) {
        void editorToDestroy.destroy();
      }

      const sourceToDestroy = sourceView;
      sourceView = null;
      sourceToDestroy?.destroy();
    };
  });

  return (
    <>
      <Header
        title={activeTitle()}
        modLabel={MOD_LABEL}
        saveStatus={saveStatus()}
        saveError={saveError()}
        mode={mode()}
        onTogglePicker={togglePicker}
        onToggleMode={toggleEditorMode}
        onImportClick={() => fileInputEl?.click()}
        onExportClick={exportCurrentNote}
      />

      <input
        id="import-file-input"
        type="file"
        accept=".md,.txt,.markdown,text/markdown,text/plain"
        multiple
        hidden
        ref={(el) => (fileInputEl = el)}
        onChange={(event) => {
          const files = event.currentTarget.files;
          if (files && files.length > 0) {
            void importFiles(files);
            event.currentTarget.value = '';
          }
        }}
      />

      <main class="editor-shell">
        <div
          id="rich-editor-container"
          class="editor-pane rich-pane"
          ref={(el) => (richContainerEl = el)}
        />
        <div
          id="source-editor-container"
          class="editor-pane source-pane"
          hidden
          ref={(el) => (sourceContainerEl = el)}
        />
      </main>

      <QuickPicker
        open={pickerOpen()}
        notes={state.notes}
        activeNoteId={state.activeNoteId}
        onSelectNote={switchToNote}
        onCreateNote={createAndOpenNewNote}
        onDeleteNote={deleteNoteById}
        onClose={closePicker}
      />

      <DropOverlay visible={dragActive()} />
      <Toast message={toastMessage()} visible={toastVisible()} />
    </>
  );
}
