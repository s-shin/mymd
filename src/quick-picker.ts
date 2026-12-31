import {
  extractExcerpt,
  extractTitle,
  formatTimestamp,
  sortNotesByUpdatedAt,
} from './storage';
import type { Note } from './types';

export type QuickPickerCallbacks = {
  getNotes: () => readonly Note[];
  getActiveNoteId: () => string;
  onSelectNote: (noteId: string) => void;
  onCreateNote: () => void;
  onDeleteNote: (noteId: string) => void;
  onClose: () => void;
};

export type QuickPickerController = {
  isOpen: () => boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  refresh: () => void;
};

const ICON_SEARCH = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
const ICON_PLUS = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;
const ICON_TRASH = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>`;

export function createQuickPicker(callbacks: QuickPickerCallbacks): QuickPickerController {
  const dialog = document.createElement('dialog');
  dialog.id = 'quick-picker-dialog';
  dialog.className = 'picker-dialog';
  dialog.setAttribute('aria-label', 'メモを切り替え');

  dialog.innerHTML = `
    <div class="picker-panel">
      <div class="picker-search-row">
        <span class="picker-search-icon">${ICON_SEARCH}</span>
        <input
          id="picker-search-input"
          class="picker-search-input"
          type="text"
          placeholder="タイトル・本文でメモを検索…"
          autocomplete="off"
          spellcheck="false"
        />
        <button
          id="picker-new-btn"
          class="picker-new-btn"
          type="button"
          title="新規メモを作成"
        >
          ${ICON_PLUS}
          <span>新規メモ</span>
        </button>
      </div>
      <div id="picker-list" class="picker-list" role="listbox" aria-label="メモ一覧"></div>
      <div class="picker-footer">
        <span class="picker-count" id="picker-count"></span>
        <div class="picker-hints">
          <span><kbd>↑</kbd><kbd>↓</kbd> 選択</span>
          <span><kbd>Enter</kbd> 開く</span>
          <span><kbd>Esc</kbd> 閉じる</span>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(dialog);

  const searchInput = dialog.querySelector<HTMLInputElement>('#picker-search-input')!;
  const newBtn = dialog.querySelector<HTMLButtonElement>('#picker-new-btn')!;
  const listEl = dialog.querySelector<HTMLDivElement>('#picker-list')!;
  const countEl = dialog.querySelector<HTMLSpanElement>('#picker-count')!;

  let filteredNotes: Note[] = [];
  let selectedIndex = 0;
  let pendingDeleteId: string | null = null;
  let confirmTimer: number | null = null;

  function clearPendingDelete(): void {
    pendingDeleteId = null;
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
      pendingDeleteId = null;
      confirmTimer = null;
      renderList();
    }, 6000);
  }

  function filterNotes(): Note[] {
    const query = searchInput.value.trim().toLowerCase();
    const sorted = sortNotesByUpdatedAt(callbacks.getNotes());
    if (!query) return sorted;

    return sorted.filter((note) => {
      const title = extractTitle(note.content).toLowerCase();
      return title.includes(query) || note.content.toLowerCase().includes(query);
    });
  }

  function updateActiveHighlight(): void {
    const rows = listEl.querySelectorAll<HTMLDivElement>('.picker-item');
    rows.forEach((row, index) => {
      const isSelected = index === selectedIndex;
      row.classList.toggle('is-selected', isSelected);
      row.setAttribute('aria-selected', String(isSelected));
      if (isSelected) {
        row.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function renderList(): void {
    const activeId = callbacks.getActiveNoteId();
    const totalCount = callbacks.getNotes().length;
    filteredNotes = filterNotes();

    if (filteredNotes.length === 0) {
      selectedIndex = -1;
      countEl.textContent = `0 / ${totalCount} 件`;
      listEl.innerHTML = '';

      const empty = document.createElement('div');
      empty.className = 'picker-empty';

      const msg = document.createElement('p');
      msg.textContent = '一致するメモが見つかりません';

      const createFromEmpty = document.createElement('button');
      createFromEmpty.type = 'button';
      createFromEmpty.className = 'picker-empty-btn';
      createFromEmpty.textContent = '新しいメモを作成';
      createFromEmpty.addEventListener('click', () => {
        close();
        callbacks.onCreateNote();
      });

      empty.append(msg, createFromEmpty);
      listEl.appendChild(empty);
      return;
    }

    if (selectedIndex < 0 || selectedIndex >= filteredNotes.length) {
      selectedIndex = 0;
    }

    const query = searchInput.value.trim();
    countEl.textContent = query
      ? `${filteredNotes.length} / ${totalCount} 件`
      : `${totalCount} 件`;

    const fragment = document.createDocumentFragment();

    filteredNotes.forEach((note, index) => {
      const isCurrent = note.id === activeId;
      const isConfirming = note.id === pendingDeleteId;

      const row = document.createElement('div');
      row.className = 'picker-item';
      if (index === selectedIndex) row.classList.add('is-selected');
      if (isCurrent) row.classList.add('is-current');
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(index === selectedIndex));
      row.dataset.noteId = note.id;

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'picker-item-main';
      mainBtn.tabIndex = -1;

      const titleRow = document.createElement('div');
      titleRow.className = 'picker-item-title-row';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'picker-item-title';
      titleSpan.textContent = extractTitle(note.content);
      titleRow.appendChild(titleSpan);

      if (isCurrent) {
        const badge = document.createElement('span');
        badge.className = 'picker-current-badge';
        badge.textContent = '編集中';
        titleRow.appendChild(badge);
      }

      const metaSpan = document.createElement('span');
      metaSpan.className = 'picker-item-time';
      metaSpan.textContent = formatTimestamp(note.updatedAt);

      const excerptText = extractExcerpt(note.content);
      const bottomRow = document.createElement('div');
      bottomRow.className = 'picker-item-bottom';

      const excerptSpan = document.createElement('span');
      excerptSpan.className = 'picker-item-excerpt';
      excerptSpan.textContent = excerptText || '本文なし';

      bottomRow.append(excerptSpan, metaSpan);
      mainBtn.append(titleRow, bottomRow);

      mainBtn.addEventListener('click', () => {
        clearPendingDelete();
        close();
        callbacks.onSelectNote(note.id);
      });

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = isConfirming
        ? 'picker-delete-btn is-confirming'
        : 'picker-delete-btn';
      deleteBtn.setAttribute(
        'aria-label',
        isConfirming ? '削除を確定' : 'このメモを削除'
      );
      deleteBtn.title = isConfirming ? 'もう一度クリックして削除' : '削除';
      deleteBtn.tabIndex = -1;

      if (isConfirming) {
        deleteBtn.textContent = '削除?';
      } else {
        deleteBtn.innerHTML = ICON_TRASH;
      }

      deleteBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        if (pendingDeleteId === note.id) {
          clearPendingDelete();
          callbacks.onDeleteNote(note.id);
          renderList();
        } else {
          pendingDeleteId = note.id;
          scheduleConfirmReset();
          renderList();
        }
      });

      row.addEventListener('mouseenter', () => {
        if (selectedIndex !== index) {
          selectedIndex = index;
          updateActiveHighlight();
        }
      });

      row.append(mainBtn, deleteBtn);
      fragment.appendChild(row);
    });

    listEl.innerHTML = '';
    listEl.appendChild(fragment);
  }

  function open(): void {
    if (dialog.open) return;
    clearPendingDelete();
    searchInput.value = '';
    const sorted = sortNotesByUpdatedAt(callbacks.getNotes());
    const activeIndex = sorted.findIndex((note) => note.id === callbacks.getActiveNoteId());
    selectedIndex = activeIndex >= 0 ? activeIndex : 0;
    renderList();
    dialog.showModal();
    searchInput.focus();
    updateActiveHighlight();
  }

  function close(): void {
    if (!dialog.open) return;
    clearPendingDelete();
    dialog.close();
  }

  function toggle(): void {
    if (dialog.open) {
      close();
    } else {
      open();
    }
  }

  searchInput.addEventListener('input', () => {
    clearPendingDelete();
    selectedIndex = 0;
    renderList();
  });

  searchInput.addEventListener('keydown', (event) => {
    if (event.isComposing) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filteredNotes.length === 0) return;
      clearPendingDelete();
      selectedIndex = (selectedIndex + 1) % filteredNotes.length;
      updateActiveHighlight();
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filteredNotes.length === 0) return;
      clearPendingDelete();
      selectedIndex =
        (selectedIndex - 1 + filteredNotes.length) % filteredNotes.length;
      updateActiveHighlight();
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const target = filteredNotes[selectedIndex];
      if (!target) return;
      clearPendingDelete();
      close();
      callbacks.onSelectNote(target.id);
    }
  });

  newBtn.addEventListener('click', () => {
    clearPendingDelete();
    close();
    callbacks.onCreateNote();
  });

  // Close when clicking the dialog backdrop outside the panel
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      close();
    }
  });

  dialog.addEventListener('close', () => {
    clearPendingDelete();
    callbacks.onClose();
  });

  return {
    isOpen: () => dialog.open,
    open,
    close,
    toggle,
    refresh: () => {
      if (dialog.open) renderList();
    },
  };
}
