import { IconUpload } from './icons';

export type DropOverlayProps = {
  visible: boolean;
};

export function DropOverlay(props: DropOverlayProps) {
  return (
    <div
      id="drop-overlay"
      class="drop-overlay"
      hidden={!props.visible}
      aria-hidden="true"
    >
      <div class="drop-overlay-card">
        <IconUpload />
        <p>.md / .txt ファイルをドロップして新規メモとして取り込む</p>
      </div>
    </div>
  );
}
