import {
  Editor,
  defaultValueCtx,
  editorViewCtx,
  editorViewOptionsCtx,
  rootCtx,
} from '@milkdown/core';
import { history } from '@milkdown/plugin-history';
import { listener, listenerConfigCtx, listenerCtx } from '@milkdown/plugin-listener';
import { commonmark } from '@milkdown/preset-commonmark';
import { gfm, taskCheckboxPlugin } from '@milkdown/preset-gfm';
import { getMarkdown, replaceAll } from '@milkdown/utils';

export type MarkdownEditorController = {
  setMarkdown: (markdown: string) => void;
  getMarkdown: () => string;
  focus: () => void;
  setVisible: (visible: boolean) => void;
  destroy: () => Promise<void>;
};

export type MarkdownEditorOptions = {
  container: HTMLElement;
  initialMarkdown: string;
  onChange: (markdown: string) => void;
};

export async function createMarkdownEditor({
  container,
  initialMarkdown,
  onChange,
}: MarkdownEditorOptions): Promise<MarkdownEditorController> {
  let isSyncing = false;

  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, container);
      ctx.set(defaultValueCtx, initialMarkdown);
      ctx.set(editorViewOptionsCtx, {
        attributes: {
          class: 'mymd-prosemirror',
          'aria-label': 'Markdown エディタ',
        },
      });
    })
    .use(commonmark)
    .use(gfm)
    .use(taskCheckboxPlugin)
    .use(history)
    .use(listener)
    .config((ctx) => {
      // Zero debounce here so `isSyncing` guards programmatic updates deterministically.
      // Auto-save debouncing is handled at the app layer.
      ctx.set(listenerConfigCtx, { debounce: 0 });
      ctx.get(listenerCtx).markdownUpdated((_ctx, markdown, prevMarkdown) => {
        if (isSyncing || markdown === prevMarkdown) return;
        onChange(markdown);
      });
    })
    .create();

  return {
    setMarkdown(markdown: string): void {
      isSyncing = true;
      try {
        // flush = true recreates EditorState so Undo history is cleared across note switches.
        editor.action(replaceAll(markdown, true));
      } finally {
        isSyncing = false;
      }
    },
    getMarkdown(): string {
      return editor.action(getMarkdown());
    },
    focus(): void {
      try {
        editor.action((ctx) => {
          const view = ctx.get(editorViewCtx);
          view.focus();
        });
      } catch {
        // Ignore if editor view is not mounted
      }
    },
    setVisible(visible: boolean): void {
      container.hidden = !visible;
    },
    async destroy(): Promise<void> {
      await editor.destroy();
    },
  };
}
