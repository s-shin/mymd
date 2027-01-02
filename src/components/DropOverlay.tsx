import { IconUpload } from './icons';
import styles from './DropOverlay.module.css';

export type DropOverlayProps = {
  visible: boolean;
};

export function DropOverlay(props: DropOverlayProps) {
  return (
    <div
      id="drop-overlay"
      class={styles.overlay}
      hidden={!props.visible}
      aria-hidden="true"
    >
      <div class={styles.card}>
        <IconUpload />
        <p>.md / .txt ファイルをドロップして新規メモとして取り込む</p>
      </div>
    </div>
  );
}
