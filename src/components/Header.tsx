import { Show } from 'solid-js';
import type { EditorMode, SaveStatus } from '../types';
import {
  IconChevron,
  IconCode,
  IconDownload,
  IconEye,
  IconUpload,
} from './icons';

export type HeaderProps = {
  title: string;
  modLabel: string;
  saveStatus: SaveStatus;
  saveError: string;
  mode: EditorMode;
  onTogglePicker: () => void;
  onToggleMode: () => void;
  onImportClick: () => void;
  onExportClick: () => void;
};

export function Header(props: HeaderProps) {
  const statusLabel = () => {
    if (props.saveStatus === 'saving') return '保存中…';
    if (props.saveStatus === 'error') return '保存エラー';
    return '保存済み';
  };

  const statusTitle = () => {
    if (props.saveStatus === 'saving') return '変更をローカルに保存しています';
    if (props.saveStatus === 'error') {
      return props.saveError || 'localStorage への保存に失敗しました';
    }
    return 'ブラウザのローカルストレージに保存済み';
  };

  const isSource = () => props.mode === 'source';

  return (
    <header class="app-header">
      <div class="header-left">
        <button
          id="note-title-btn"
          class="title-button"
          type="button"
          title={`メモを切り替え (${props.modLabel}K)`}
          aria-label={`現在のメモ: ${props.title}（クリックして切り替え）`}
          aria-haspopup="dialog"
          aria-controls="quick-picker-dialog"
          onClick={() => props.onTogglePicker()}
        >
          <span id="note-title-text" class="title-text">
            {props.title}
          </span>
          <span class="title-chevron">
            <IconChevron />
          </span>
          <kbd class="header-kbd">{props.modLabel}K</kbd>
        </button>
      </div>

      <div class="header-right">
        <span
          id="save-status"
          class={[
            'save-status',
            {
              'is-saved': props.saveStatus === 'saved',
              'is-saving': props.saveStatus === 'saving',
              'is-error': props.saveStatus === 'error',
            },
          ]}
          role="status"
          aria-live="polite"
          title={statusTitle()}
        >
          <span class="save-dot" aria-hidden="true" />
          <span id="save-status-text" class="save-status-text">
            {statusLabel()}
          </span>
        </span>

        <button
          id="mode-toggle-btn"
          class={['header-btn', { 'is-active': isSource() }]}
          type="button"
          title={
            isSource()
              ? `リッチ表示に切り替え (${props.modLabel}E)`
              : `ソース表示に切り替え (${props.modLabel}E)`
          }
          aria-pressed={isSource() ? 'true' : 'false'}
          onClick={() => props.onToggleMode()}
        >
          <span id="mode-toggle-icon" class="btn-icon">
            <Show when={isSource()} fallback={<IconCode />}>
              <IconEye />
            </Show>
          </span>
          <span id="mode-toggle-label" class="btn-label">
            {isSource() ? 'リッチ' : 'ソース'}
          </span>
        </button>

        <div class="header-divider" aria-hidden="true" />

        <button
          id="import-btn"
          class="header-icon-btn"
          type="button"
          title=".md / .txt をインポート"
          aria-label=".md または .txt ファイルをインポート"
          onClick={() => props.onImportClick()}
        >
          <IconUpload />
        </button>
        <button
          id="export-btn"
          class="header-icon-btn"
          type="button"
          title="現在のメモを .md でエクスポート"
          aria-label="現在のメモを .md でエクスポート"
          onClick={() => props.onExportClick()}
        >
          <IconDownload />
        </button>
      </div>
    </header>
  );
}
