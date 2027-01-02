import styles from './Toast.module.css';

export type ToastProps = {
  message: string;
  visible: boolean;
};

export function Toast(props: ToastProps) {
  return (
    <div
      id="toast"
      class={[styles.toast, { [styles.isVisible]: props.visible }]}
      role="status"
      aria-live="polite"
      hidden={!props.visible && !props.message}
    >
      {props.message}
    </div>
  );
}
