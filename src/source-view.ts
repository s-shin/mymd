export type SourceViewController = {
  element: HTMLTextAreaElement;
  setValue: (markdown: string) => void;
  getValue: () => string;
  isDirty: () => boolean;
  markClean: () => void;
  focus: () => void;
  setVisible: (visible: boolean) => void;
};

export type SourceViewOptions = {
  container: HTMLElement;
  initialMarkdown: string;
  onChange: (markdown: string) => void;
};

export function createSourceView({
  container,
  initialMarkdown,
  onChange,
}: SourceViewOptions): SourceViewController {
  const textarea = document.createElement('textarea');
  textarea.id = 'source-textarea';
  textarea.className = 'mymd-source-textarea';
  textarea.placeholder = '# Markdown を入力…';
  textarea.spellcheck = false;
  textarea.setAttribute('aria-label', 'Markdown ソースエディタ');
  textarea.value = initialMarkdown;

  let dirty = false;

  textarea.addEventListener('input', () => {
    dirty = true;
    onChange(textarea.value);
  });

  container.appendChild(textarea);

  return {
    element: textarea,
    setValue(markdown: string): void {
      textarea.value = markdown;
      dirty = false;
    },
    getValue(): string {
      return textarea.value;
    },
    isDirty(): boolean {
      return dirty;
    },
    markClean(): void {
      dirty = false;
    },
    focus(): void {
      textarea.focus();
    },
    setVisible(visible: boolean): void {
      container.hidden = !visible;
    },
  };
}
