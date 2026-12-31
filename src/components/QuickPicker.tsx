import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onFlush,
  onSettled,
} from 'solid-js';
import {
  extractExcerpt,
  extractTitle,
  formatTimestamp,
  sortNotesByUpdatedAt,
} from '../storage';
import type { Note } from '../types';
import { IconPlus, IconSearch, IconTrash } from './icons';

export type QuickPickerProps = {
  open: boolean;
  notes: readonly Note[];
  activeNoteId: string;
  onSelectNote: (noteId: string) => void;
  onCreateNote: () => void;
  onDeleteNote: (noteId: string) => void;
  onClose: () => void;
};

const DELETE_CONFIRM_TIMEOUT_MS = 6000;

export function QuickPicker(props: QuickPickerProps) {
  let dialogEl: HTMLDialogElement | undefined;
  let searchInputEl: HTMLInputElement | undefined;
  let listEl: HTMLDivElement | undefined;
  let confirmTimer: number | null = null;

  const [query, setQuery] = createSignal('');
  const [selectedIndex, setSelectedIndex] = createSignal(0);
  const [pendingDeleteId, setPendingDeleteId] = createSignal<string | null>(null);

  const sortedNotes = createMemo(() => sortNotesByUpdatedAt(props.notes));

  const filteredNotes = createMemo(() => {
    const q = query().trim().toLowerCase();
    const list = sortedNotes();
    if (!q) return list;

    return list.filter((note) => {
      const title = extractTitle(note.content).toLowerCase();
      return title.includes(q) || note.content.toLowerCase().includes(q);
    });
  });

  const countLabel = createMemo(() => {
    const total = props.notes.length;
    const matched = filteredNotes().length;
    return query().trim() ? `${matched} / ${total} 件` : `${total} 件`;
  });

  function clearPendingDelete(): void {
    setPendingDeleteId(null);
    if (confirmTimer !== null) {
      window.clearTimeout(confirmTimer);
      confirmTimer = null;
    }
  }

  function scheduleConfirmReset(): void {
    if (confirmTimer !== null) {
      window.clearTimeout(confirmTimer);
    }
    confirmTimer = window.setTimeout(() => {
      setPendingDeleteId(null);
      confirmTimer = null;
    }, DELETE_CONFIRM_TIMEOUT_MS);
  }

  function scrollSelectedIntoView(index: number): void {
    if (!listEl) return;
    const rows = listEl.querySelectorAll<HTMLDivElement>('.picker-item');
    rows[index]?.scrollIntoView({ block: 'nearest' });
  }

  // Clamp selected index whenever filtered list shrinks (e.g. after delete or typing)
  createEffect(
    () => filteredNotes().length,
    (len) => {
      if (len === 0) {
        setSelectedIndex(-1);
      } else if (selectedIndex() < 0 || selectedIndex() >= len) {
        setSelectedIndex(0);
      }
    }
  );

  // Sync native <dialog> modal state with props.open
  createEffect(
    () => props.open,
    (isOpen) => {
      if (!dialogEl) return;
      if (isOpen) {
        clearPendingDelete();
        setQuery('');
        const activeIdx = sortedNotes().findIndex(
          (note) => note.id === props.activeNoteId
        );
        const initialIdx = activeIdx >= 0 ? activeIdx : 0;
        setSelectedIndex(initialIdx);
        if (!dialogEl.open) {
          dialogEl.showModal();
        }
        window.requestAnimationFrame(() => {
          searchInputEl?.focus();
          scrollSelectedIntoView(initialIdx);
        });
      } else {
        clearPendingDelete();
        if (dialogEl.open) {
          dialogEl.close();
        }
      }
    }
  );

  onSettled(() => () => {
    if (confirmTimer !== null) {
      window.clearTimeout(confirmTimer);
      confirmTimer = null;
    }
  });

  function handleSelect(noteId: string): void {
    clearPendingDelete();
    onFlush(() => props.onClose());
    props.onSelectNote(noteId);
  }

  function handleCreate(): void {
    clearPendingDelete();
    onFlush(() => props.onClose());
    props.onCreateNote();
  }

  function handleSearchKeyDown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const list = filteredNotes();

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (list.length === 0) return;
      clearPendingDelete();
      const next = (selectedIndex() + 1) % list.length;
      setSelectedIndex(next);
      window.requestAnimationFrame(() => scrollSelectedIntoView(next));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.length === 0) return;
      clearPendingDelete();
      const next = (selectedIndex() - 1 + list.length) % list.length;
      setSelectedIndex(next);
      window.requestAnimationFrame(() => scrollSelectedIntoView(next));
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const target = list[selectedIndex()];
      if (!target) return;
      handleSelect(target.id);
    }
  }

  function handleDeleteClick(event: MouseEvent, noteId: string): void {
    event.stopPropagation();
    if (pendingDeleteId() === noteId) {
      clearPendingDelete();
      props.onDeleteNote(noteId);
    } else {
      setPendingDeleteId(noteId);
      scheduleConfirmReset();
    }
  }

  return (
    <dialog
      id="quick-picker-dialog"
      class="picker-dialog"
      aria-label="メモを切り替え"
      ref={(el) => (dialogEl = el)}
      onClick={(event) => {
        if (event.target === dialogEl) {
          props.onClose();
        }
      }}
      onClose={() => {
        clearPendingDelete();
        if (props.open) {
          props.onClose();
        }
      }}
    >
      <div class="picker-panel">
        <div class="picker-search-row">
          <span class="picker-search-icon">
            <IconSearch />
          </span>
          <input
            id="picker-search-input"
            class="picker-search-input"
            type="text"
            placeholder="タイトル・本文でメモを検索…"
            autocomplete="off"
            spellcheck={false}
            ref={(el) => (searchInputEl = el)}
            value={query()}
            onInput={(event) => {
              clearPendingDelete();
              setQuery(event.currentTarget.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleSearchKeyDown}
          />
          <button
            id="picker-new-btn"
            class="picker-new-btn"
            type="button"
            title="新規メモを作成"
            onClick={handleCreate}
          >
            <IconPlus />
            <span>新規メモ</span>
          </button>
        </div>

        <div
          id="picker-list"
          class="picker-list"
          role="listbox"
          aria-label="メモ一覧"
          ref={(el) => (listEl = el)}
        >
          <For
            each={filteredNotes()}
            fallback={
              <div class="picker-empty">
                <p>一致するメモが見つかりません</p>
                <button
                  type="button"
                  class="picker-empty-btn"
                  onClick={handleCreate}
                >
                  新しいメモを作成
                </button>
              </div>
            }
          >
            {(note, index) => (
              <div
                class={[
                  'picker-item',
                  {
                    'is-selected': selectedIndex() === index(),
                    'is-current': note.id === props.activeNoteId,
                  },
                ]}
                role="option"
                aria-selected={selectedIndex() === index() ? 'true' : 'false'}
                data-note-id={note.id}
                onMouseEnter={() => {
                  if (selectedIndex() !== index()) {
                    setSelectedIndex(index());
                  }
                }}
              >
                <button
                  type="button"
                  class="picker-item-main"
                  tabindex={-1}
                  onClick={() => handleSelect(note.id)}
                >
                  <div class="picker-item-title-row">
                    <span class="picker-item-title">
                      {extractTitle(note.content)}
                    </span>
                    <Show when={note.id === props.activeNoteId}>
                      <span class="picker-current-badge">編集中</span>
                    </Show>
                  </div>
                  <div class="picker-item-bottom">
                    <span class="picker-item-excerpt">
                      {extractExcerpt(note.content) || '本文なし'}
                    </span>
                    <span class="picker-item-time">
                      {formatTimestamp(note.updatedAt)}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  class={[
                    'picker-delete-btn',
                    { 'is-confirming': pendingDeleteId() === note.id },
                  ]}
                  aria-label={
                    pendingDeleteId() === note.id
                      ? '削除を確定'
                      : 'このメモを削除'
                  }
                  title={
                    pendingDeleteId() === note.id
                      ? 'もう一度クリックして削除'
                      : '削除'
                  }
                  tabindex={-1}
                  onClick={(event) => handleDeleteClick(event, note.id)}
                >
                  <Show
                    when={pendingDeleteId() === note.id}
                    fallback={<IconTrash />}
                  >
                    削除?
                  </Show>
                </button>
              </div>
            )}
          </For>
        </div>

        <div class="picker-footer">
          <span class="picker-count" id="picker-count">
            {countLabel()}
          </span>
          <div class="picker-hints">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> 選択
            </span>
            <span>
              <kbd>Enter</kbd> 開く
            </span>
            <span>
              <kbd>Esc</kbd> 閉じる
            </span>
          </div>
        </div>
      </div>
    </dialog>
  );
}
