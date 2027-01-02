import { codeBlockSchema } from '@milkdown/preset-commonmark';
import { exitCode } from '@milkdown/prose/commands';
import { TextSelection } from '@milkdown/prose/state';
import { $shortcut, $view } from '@milkdown/utils';
import styles from './code-block-view.module.css';

const LANGUAGE_DATALIST_ID = 'mymd-code-languages';

const LANGUAGE_SUGGESTIONS = [
  'bash',
  'c',
  'cpp',
  'csharp',
  'css',
  'diff',
  'go',
  'graphql',
  'html',
  'ini',
  'java',
  'javascript',
  'js',
  'json',
  'jsx',
  'kotlin',
  'less',
  'lua',
  'makefile',
  'markdown',
  'md',
  'objectivec',
  'perl',
  'php',
  'plaintext',
  'py',
  'python',
  'r',
  'rb',
  'ruby',
  'rs',
  'rust',
  'scss',
  'sh',
  'shell',
  'sql',
  'swift',
  'text',
  'ts',
  'tsx',
  'typescript',
  'wasm',
  'xml',
  'yaml',
  'yml',
  'zsh',
];

function ensureLanguageDatalist(): void {
  if (document.getElementById(LANGUAGE_DATALIST_ID)) return;
  const datalist = document.createElement('datalist');
  datalist.id = LANGUAGE_DATALIST_ID;
  for (const lang of LANGUAGE_SUGGESTIONS) {
    const option = document.createElement('option');
    option.value = lang;
    datalist.appendChild(option);
  }
  document.body.appendChild(datalist);
}

export const codeBlockView = $view(codeBlockSchema.node, () => {
  return (initialNode, view, getPos) => {
    ensureLanguageDatalist();

    let currentNode = initialNode;

    const wrapper = document.createElement('div');
    wrapper.className = styles.block;

    const header = document.createElement('div');
    header.className = styles.header;
    header.contentEditable = 'false';

    const langWrap = document.createElement('span');
    langWrap.className = styles.langWrap;

    const langInput = document.createElement('input');
    langInput.type = 'text';
    langInput.className = styles.langInput;
    langInput.size = 1;
    langInput.setAttribute('list', LANGUAGE_DATALIST_ID);
    langInput.placeholder = 'plain';
    langInput.spellcheck = false;
    langInput.autocomplete = 'off';
    langInput.setAttribute('aria-label', 'コードブロックの言語');

    const pre = document.createElement('pre');
    pre.className = styles.pre;

    const code = document.createElement('code');
    code.spellcheck = false;
    pre.appendChild(code);

    langWrap.appendChild(langInput);
    header.appendChild(langWrap);
    wrapper.append(header, pre);

    const syncLanguageAttrs = (language: string): void => {
      if (language.length > 0) {
        wrapper.dataset.language = language;
        pre.dataset.language = language;
      } else {
        delete wrapper.dataset.language;
        delete pre.dataset.language;
      }
      if (document.activeElement !== langInput) {
        langInput.value = language;
      }
    };

    const commitLanguage = (raw: string): void => {
      const nextLanguage = raw.trim().toLowerCase();
      const pos = getPos();
      if (pos == null) return;
      const nodeAtPos = view.state.doc.nodeAt(pos);
      if (!nodeAtPos || nodeAtPos.type !== currentNode.type) return;

      const prevLanguage = typeof nodeAtPos.attrs.language === 'string'
        ? nodeAtPos.attrs.language
        : '';

      if (nextLanguage !== prevLanguage) {
        const tr = view.state.tr.setNodeAttribute(pos, 'language', nextLanguage);
        if (!nextLanguage && 'meta' in nodeAtPos.attrs) {
          tr.setNodeAttribute(pos, 'meta', null);
        }
        view.dispatch(tr);
      }

      if (nextLanguage.length > 0) {
        wrapper.dataset.language = nextLanguage;
        pre.dataset.language = nextLanguage;
      } else {
        delete wrapper.dataset.language;
        delete pre.dataset.language;
      }
      langInput.value = nextLanguage;
    };

    syncLanguageAttrs(
      typeof currentNode.attrs.language === 'string'
        ? currentNode.attrs.language
        : ''
    );

    // Mirror current text (or placeholder) into data-value so the CSS grid sizer matches exact font metrics
    const syncInputWidth = (): void => {
      langWrap.dataset.value = langInput.value || langInput.placeholder;
    };
    syncInputWidth();

    langInput.addEventListener('input', syncInputWidth);
    langInput.addEventListener('change', () => {
      commitLanguage(langInput.value);
      syncInputWidth();
    });
    langInput.addEventListener('blur', () => {
      commitLanguage(langInput.value);
      syncInputWidth();
    });
    langInput.addEventListener('keydown', (event) => {
      if (event.isComposing) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        commitLanguage(langInput.value);
        syncInputWidth();
        view.focus();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        const saved =
          typeof currentNode.attrs.language === 'string'
            ? currentNode.attrs.language
            : '';
        langInput.value = saved;
        syncInputWidth();
        view.focus();
      }
    });

    return {
      dom: wrapper,
      contentDOM: code,
      update(node) {
        if (node.type !== currentNode.type) return false;
        currentNode = node;
        syncLanguageAttrs(
          typeof node.attrs.language === 'string' ? node.attrs.language : ''
        );
        syncInputWidth();
        return true;
      },
      stopEvent(event) {
        return event.target instanceof Node && header.contains(event.target);
      },
      ignoreMutation(mutation) {
        return (
          mutation.target === header ||
          header.contains(mutation.target)
        );
      },
    };
  };
});

export const codeBlockExitShortcut = $shortcut(() => ({
  'Mod-Enter': (state, dispatch) => exitCode(state, dispatch),
  ArrowUp: (state, dispatch) => {
    const { selection } = state;
    const { $from } = selection;
    if (!selection.empty || !$from.parent.type.spec.code || $from.depth < 1) {
      return false;
    }
    const textBefore = $from.parent.textBetween(0, $from.parentOffset);
    if (textBefore.includes('\n')) return false;

    const parentIndex = $from.index($from.depth - 1);
    if (parentIndex !== 0) return false;

    const paragraph = state.schema.nodes.paragraph?.create();
    if (!paragraph) return false;

    const blockPos = $from.before();
    if (dispatch) {
      const tr = state.tr.insert(blockPos, paragraph);
      tr.setSelection(TextSelection.create(tr.doc, blockPos + 1)).scrollIntoView();
      dispatch(tr);
    }
    return true;
  },
  ArrowDown: (state, dispatch) => {
    const { selection } = state;
    const { $from } = selection;
    if (!selection.empty || !$from.parent.type.spec.code || $from.depth < 1) {
      return false;
    }
    const textAfter = $from.parent.textBetween(
      $from.parentOffset,
      $from.parent.content.size
    );
    if (textAfter.includes('\n')) return false;

    const parent = $from.node($from.depth - 1);
    const parentIndex = $from.index($from.depth - 1);
    if (parentIndex !== parent.childCount - 1) return false;

    return exitCode(state, dispatch);
  },
}));
