export type ToastProps = {
  message: string;
  visible: boolean;
};

export function Toast(props: ToastProps) {
  return (
    <div
      id="toast"
      class={['toast', { 'is-visible': props.visible }]}
      role="status"
      aria-live="polite"
      hidden={!props.visible && !props.message}
    >
      {props.message}
    </div>
  );
}
