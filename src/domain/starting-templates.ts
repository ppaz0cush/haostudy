import { documentToPlainText } from './document/plain-text';
import type { DocBlock, RichDocument, Template } from './entities';
import { documentIdFor } from './ids';

/** Fixed, because the database and every backup get the same ones on their own (`server/migrations/0003_templates.sql`). */
const WRITTEN_AT = '2026-12-26T00:00:00.000Z';

const HEADINGS: readonly [id: string, name: string, headings: readonly string[]][] = [
  [
    'tpl_design',
    'Design problem',
    [
      'Functional requirements',
      'Non-functional requirements',
      'Core entities',
      'API',
      'High-level design',
      'Deep dives',
      'What I would say in two minutes',
    ],
  ],
  [
    'tpl_pattern',
    'Pattern',
    [
      'The core problem',
      'How to recognize it in an interview',
      'The standard solution',
      'Options, and when to choose each',
      'What changes from problem to problem',
    ],
  ],
  [
    'tpl_coding',
    'Coding problem',
    ['What is asked', 'The idea', 'The code', 'Time and space', 'Mistakes I made'],
  ],
  ['tpl_story', 'Story', ['Situation', 'Task', 'Action', 'Result', 'What I learned']],
];

/** Each heading has an empty line below it, so that writing needs no Enter. */
const blocksFor = (id: string, headings: readonly string[]): DocBlock[] =>
  headings.flatMap((text, index) => [
    {
      id: `${id}_${index}_heading`,
      type: 'heading',
      props: { level: 2 },
      content: [{ type: 'text', text, styles: {} }],
      children: [],
    },
    { id: `${id}_${index}_text`, type: 'paragraph', props: {}, content: [], children: [] },
  ]);

/**
 * The templates that everybody has in the beginning. The user can change and delete them like his own, so nothing may
 * ever look for them. Existing data got them with version 7 of the data format. Never change one here: a database that
 * has them already would not notice, and a test compares it with this.
 */
export const STARTING_TEMPLATES: readonly Template[] = HEADINGS.map(([id, name], order) => ({
  id,
  name,
  documentId: documentIdFor(id),
  topicIds: [],
  order,
  createdAt: WRITTEN_AT,
  updatedAt: WRITTEN_AT,
}));

export const STARTING_TEMPLATE_TEXTS: readonly RichDocument[] = HEADINGS.map(([id, , headings]) => {
  const blocks = blocksFor(id, headings);
  return {
    id: documentIdFor(id),
    format: 'blocks',
    formatVersion: 1,
    blocks,
    plainText: documentToPlainText(blocks),
    createdAt: WRITTEN_AT,
    updatedAt: WRITTEN_AT,
  };
});
