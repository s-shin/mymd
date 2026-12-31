import {
  Editor,
  defaultValueCtx,
  editorViewCtx,
  editorViewOptionsCtx,
  rootCtx,
} from '@milkdown/core';
import { cursor } from '@milkdown/plugin-cursor';
import { highlight, highlightPluginConfig } from '@milkdown/plugin-highlight';
import { history } from '@milkdown/plugin-history';
import { listener, listenerConfigCtx, listenerCtx } from '@milkdown/plugin-listener';
import { trailing } from '@milkdown/plugin-trailing';
import { commonmark } from '@milkdown/preset-commonmark';
import { gfm, taskCheckboxPlugin } from '@milkdown/preset-gfm';
import { getMarkdown, replaceAll } from '@milkdown/utils';
import { common, createLowlight } from 'lowlight';
import { createParser, type Parser } from 'prosemirror-highlight/lowlight';
import { codeBlockExitShortcut, codeBlockView } from './code-block-view';

function createSafeLowlightParser(): Parser {
  const lowlight = createLowlight(common);
  const parse = createParser(lowlight);

  return (options) => {
    const language = options.language?.trim().toLowerCase();
    // Skip auto-detection on untagged blocks and avoid throwing on unknown languages
    if (!language || !lowlight.registered(language)) {
      return [];
    }
    return parse({ ...options, language });
  };
}

const codeBlockHighlightParser = createSafeLowlightParser();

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
    .use(codeBlockView)
    .use(codeBlockExitShortcut)
    .use(highlight)
    .use(cursor)
    .use(trailing)
    .use(history)
    .use(listener)
    .config((ctx) => {
      ctx.set(highlightPluginConfig.key, {
        parser: codeBlockHighlightParser,
      });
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
