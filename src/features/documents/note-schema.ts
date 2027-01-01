import { createStyleSpec, defaultStyleSpecs } from '@blocknote/core';

/** Words with a note. The note is not continued by what is typed behind them. */
const note = createStyleSpec(
  { type: 'note', propSchema: 'string' },
  {
    render: () => {
      const dom = document.createElement('span');
      return { dom, contentDOM: dom };
    },
  },
);
note.implementation.mark = note.implementation.mark.extend({ inclusive: false });

/** The editor's own code allows nothing else on the same words. A note is no formatting, so it can be on code as well. */
const code: typeof defaultStyleSpecs.code = {
  ...defaultStyleSpecs.code,
  implementation: {
    ...defaultStyleSpecs.code.implementation,
    mark: defaultStyleSpecs.code.implementation.mark.extend({
      excludes: [...Object.keys(defaultStyleSpecs), 'link'].join(' '),
    }),
  },
};

/** The note comes first. So it is around everything else, and one note is one element however bold some of its words are. */
export const STYLE_SPECS = { note, ...defaultStyleSpecs, code };

interface AnySpec {
  config: { propSchema: object };
  implementation: object;
}

/** What is not set is not stored. */
const NOTE = { default: undefined, type: 'string' } as const;

/** Lets every kind of block have a note. Their types do not say so, because nobody but `editor-notes.ts` asks for it. */
export const withNotes = <T extends Record<string, unknown>>(specs: T): T =>
  Object.fromEntries(
    Object.entries(specs as Record<string, AnySpec>).map(([type, spec]) => {
      const { config, implementation } = spec;
      const propSchema = { ...config.propSchema, note: NOTE };
      const next = { ...spec, config: { ...config, propSchema }, implementation };
      // Only a table brings an element of its own, which has to know its properties as well.
      const { node } = implementation as { node?: TableNode };
      if (node) next.implementation = { ...implementation, node: node.extend(NOTE_OF_TABLE) };
      return [type, next];
    }),
  ) as T;

interface TableNode {
  extend: (more: object) => unknown;
}

const NOTE_OF_TABLE = {
  addAttributes(this: { parent?: () => object }) {
    return {
      ...this.parent?.(),
      note: {
        default: undefined,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-note') ?? undefined,
        renderHTML: (attrs: { note?: string }) => (attrs.note ? { 'data-note': attrs.note } : {}),
      },
    };
  },
};
