import { Show } from 'solid-js';
import type { EditorMode, SaveStatus } from '../types';
import {
  IconChevron,
  IconCode,
  IconDownload,
  IconEye,
  IconUpload,
} from './icons';
import styles from './Header.module.css';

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
    <header class={styles.header}>
      <div class={styles.left}>
        <button
          id="note-title-btn"
          class={styles.titleButton}
          type="button"
          title={`メモを切り替え (${props.modLabel}K)`}
          aria-label={`現在のメモ: ${props.title}（クリックして切り替え）`}
          aria-haspopup="dialog"
          aria-controls="quick-picker-dialog"
          onClick={() => props.onTogglePicker()}
        >
          <span id="note-title-text" class={styles.titleText}>
            {props.title}
          </span>
          <span class={styles.titleChevron}>
            <IconChevron />
          </span>
          <kbd class={styles.kbd}>{props.modLabel}K</kbd>
        </button>
      </div>

      <div class={styles.right}>
        <span
          id="save-status"
          class={[
            styles.saveStatus,
            {
              [styles.isSaving]: props.saveStatus === 'saving',
              [styles.isError]: props.saveStatus === 'error',
            },
          ]}
          role="status"
          aria-live="polite"
          title={statusTitle()}
        >
          <span class={styles.saveDot} aria-hidden="true" />
          <span id="save-status-text" class={styles.saveStatusText}>
            {statusLabel()}
          </span>
        </span>

        <button
          id="mode-toggle-btn"
          class={[styles.modeBtn, { [styles.isActive]: isSource() }]}
          type="button"
          title={
            isSource()
              ? `リッチ表示に切り替え (${props.modLabel}E)`
              : `ソース表示に切り替え (${props.modLabel}E)`
          }
          aria-pressed={isSource() ? 'true' : 'false'}
          onClick={() => props.onToggleMode()}
        >
          <span id="mode-toggle-icon" class={styles.btnIcon}>
            <Show when={isSource()} fallback={<IconCode />}>
              <IconEye />
            </Show>
          </span>
          <span id="mode-toggle-label" class={styles.btnLabel}>
            {isSource() ? 'リッチ' : 'ソース'}
          </span>
        </button>

        <div class={styles.divider} aria-hidden="true" />

        <button
          id="import-btn"
          class={styles.iconBtn}
          type="button"
          title=".md / .txt をインポート"
          aria-label=".md または .txt ファイルをインポート"
          onClick={() => props.onImportClick()}
        >
          <IconUpload />
        </button>
        <button
          id="export-btn"
          class={styles.iconBtn}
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
