import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import {
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { EditorState, type Extension } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightSpecialChars,
  keymap,
  placeholder,
} from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

export type SourceViewController = {
  setValue: (markdown: string) => void;
  getValue: () => string;
  isDirty: () => boolean;
  markClean: () => void;
  focus: () => void;
  setVisible: (visible: boolean) => void;
  destroy: () => void;
};

export type SourceViewOptions = {
  container: HTMLElement;
  initialMarkdown: string;
  onChange: (markdown: string) => void;
};

// Map Lezer highlight tags directly to CSS variables so OS light/dark switching stays instant.
const mymdHighlightStyle = HighlightStyle.define([
  { tag: t.heading, color: 'var(--text)', fontWeight: '700' },
  { tag: t.heading1, color: 'var(--text)', fontWeight: '700', fontSize: '1.15em' },
  { tag: t.heading2, color: 'var(--text)', fontWeight: '700', fontSize: '1.08em' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, color: 'var(--text-muted)', textDecoration: 'line-through' },
  { tag: [t.meta, t.processingInstruction], color: 'var(--text-muted)' },
  { tag: t.contentSeparator, color: 'var(--text-muted)' },
  { tag: t.quote, color: 'var(--text-secondary)', fontStyle: 'italic' },
  { tag: t.link, color: 'var(--accent-text)', textDecoration: 'underline' },
  { tag: t.url, color: 'var(--syntax-attr)' },
  { tag: [t.monospace, t.atom], color: 'var(--syntax-string)' },
  { tag: [t.comment], color: 'var(--syntax-comment)', fontStyle: 'italic' },
  {
    tag: [t.keyword, t.operatorKeyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword],
    color: 'var(--syntax-keyword)',
  },
  {
    tag: [t.string, t.special(t.string), t.regexp],
    color: 'var(--syntax-string)',
  },
  {
    tag: [t.number, t.bool, t.null, t.integer, t.float],
    color: 'var(--syntax-number)',
  },
  {
    tag: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.variableName)],
    color: 'var(--syntax-title)',
  },
  {
    tag: [t.typeName, t.className, t.standard(t.typeName), t.namespace],
    color: 'var(--syntax-type)',
  },
  {
    tag: [t.propertyName, t.attributeName, t.variableName],
    color: 'var(--syntax-attr)',
  },
  { tag: [t.tagName, t.angleBracket], color: 'var(--syntax-tag)' },
  { tag: t.inserted, color: 'var(--syntax-add)', backgroundColor: 'var(--syntax-add-bg)' },
  { tag: t.deleted, color: 'var(--syntax-del)', backgroundColor: 'var(--syntax-del-bg)' },
]);

const mymdEditorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    color: 'var(--text)',
    fontFamily: 'var(--font-mono)',
    fontSize: '14px',
    lineHeight: '1.75',
    fontVariantLigatures: 'none',
    fontFeatureSettings: '"liga" 0',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-scroller': {
    fontFamily: 'inherit',
    lineHeight: 'inherit',
    overflow: 'visible',
  },
  '.cm-content': {
    padding: '0',
    minHeight: 'calc(100vh - var(--header-height) - 160px)',
    caretColor: 'var(--text)',
  },
  '.cm-line': {
    padding: '0',
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--bg-subtle)',
    borderRadius: '3px',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--text)',
    borderLeftWidth: '1.5px',
  },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'var(--accent-soft)',
  },
  '.cm-selectionMatch': {
    backgroundColor: 'var(--bg-active)',
    borderRadius: '2px',
  },
  '.cm-placeholder': {
    color: 'var(--text-muted)',
  },
  '.cm-matchingBracket': {
    backgroundColor: 'var(--bg-active)',
    outline: '1px solid var(--border-strong)',
    borderRadius: '2px',
  },
  '.cm-panels': {
    backgroundColor: 'var(--bg-elevated)',
    color: 'var(--text)',
    border: '1px solid var(--border-strong)',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-toast)',
    fontFamily: 'var(--font-sans)',
  },
  '.cm-panels.cm-panels-top': {
    position: 'sticky',
    top: 'calc(var(--header-height) + 8px)',
    zIndex: '10',
    marginBottom: '12px',
    borderBottom: '1px solid var(--border-strong)',
  },
  '.cm-panels.cm-panels-bottom': {
    position: 'sticky',
    bottom: '16px',
    zIndex: '10',
    marginTop: '16px',
    borderTop: '1px solid var(--border-strong)',
  },
  '.cm-search': {
    padding: '8px 10px',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '8px',
    fontSize: '12.5px',
  },
  '.cm-search input, .cm-search button': {
    fontFamily: 'inherit',
    fontSize: '12.5px',
    color: 'var(--text)',
    backgroundColor: 'var(--bg-subtle)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-sm)',
    padding: '3px 8px',
  },
  '.cm-search button': {
    cursor: 'pointer',
    backgroundImage: 'none',
  },
  '.cm-search button:hover': {
    backgroundColor: 'var(--bg-hover)',
  },
  '.cm-search input:focus-visible, .cm-search button:focus-visible': {
    outline: 'none',
    borderColor: 'var(--accent)',
    boxShadow: '0 0 0 2px var(--accent-soft)',
  },
  '.cm-search label': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    color: 'var(--text-secondary)',
  },
  '.cm-search [name="close"]': {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    color: 'var(--text-muted)',
    fontSize: '15px',
    lineHeight: '1',
    padding: '2px 6px',
  },
});

export function createSourceView({
  container,
  initialMarkdown,
  onChange,
}: SourceViewOptions): SourceViewController {
  let dirty = false;
  let isSyncing = false;

  const baseExtensions: Extension[] = [
    highlightSpecialChars(),
    history(),
    drawSelection(),
    dropCursor(),
    indentOnInput(),
    bracketMatching(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    EditorView.lineWrapping,
    placeholder('# Markdown を入力…'),
    EditorView.contentAttributes.of({
      'aria-label': 'Markdown ソースエディタ',
      spellcheck: 'false',
    }),
    keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
    markdown({
      base: markdownLanguage,
      codeLanguages: languages,
    }),
    syntaxHighlighting(mymdHighlightStyle),
    mymdEditorTheme,
    EditorView.updateListener.of((update) => {
      if (!update.docChanged || isSyncing) return;
      dirty = true;
      onChange(update.state.doc.toString());
    }),
  ];

  const createState = (doc: string): EditorState =>
    EditorState.create({
      doc,
      extensions: baseExtensions,
    });

  const view = new EditorView({
    state: createState(initialMarkdown),
    parent: container,
  });

  return {
    setValue(markdownText: string): void {
      isSyncing = true;
      try {
        // Recreate EditorState so Undo history does not leak across notes.
        view.setState(createState(markdownText));
        dirty = false;
      } finally {
        isSyncing = false;
      }
    },
    getValue(): string {
      return view.state.doc.toString();
    },
    isDirty(): boolean {
      return dirty;
    },
    markClean(): void {
      dirty = false;
    },
    focus(): void {
      view.focus();
    },
    setVisible(visible: boolean): void {
      container.hidden = !visible;
    },
    destroy(): void {
      view.destroy();
    },
  };
}
