import type { ComponentType, ReactNode } from 'react';
import { FORGOTTEN_AFTER_DAYS, type Status } from '@/domain';
import { ORDER_LABELS } from '@/features/practice';
import { routes } from '@/navigation';
import { IS_PRACTICED } from '@/shared/config/space';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { Kbd } from '@/shared/ui/Kbd';
import { Dot } from '@/shared/ui/Tag';
import {
  ComesBack,
  Diagrams,
  DrawingNames,
  KindsOfPage,
  StatusMeanings,
  type KindOfPage,
} from './from-the-app';
import { Pairs, To } from './parts';
import { Arrow, ConceptNode, NotedWords } from './signs';
import { WordsPicture, type Word } from './WordsPicture';

/**
 * What “How it works” says. He knows the app and has forgotten one detail, which he wants to find within seconds. So the page stays short: about 600 words besides the diagram, and nothing that one
 * sees while using the app. Whoever adds a line looks for one that can go.
 *
 * These sentences stand nowhere else: when something works in another way than before, change them here. Simple English, the words of the app, only what is true today, and what he looks
 * for at the beginning. What the app knows itself comes from it (`from-the-app.tsx`), and here is only what it means. In Life, nothing is said about what only Tech has: `IS_PRACTICED`.
 */

const WORDS: readonly Word[] = [
  {
    name: 'Workspace',
    example: IS_PRACTICED ? 'Tech' : 'Life',
    means: 'Tech or Life. They share only the kinds of line.',
    leadsTo: { Folder: '' },
  },
  {
    name: 'Folder',
    example: 'K8s',
    means: 'An item on the left side, for table views and folders.',
    leadsTo: { 'Table view': '' },
  },
  {
    name: 'Table view',
    example: 'Everything',
    means: 'A list of concepts with its own filter, sorting and columns.',
    leadsTo: { Practice: '', Concept: 'shows many' },
  },
  ...(IS_PRACTICED
    ? [
        {
          name: 'Practice',
          example: 'one by one',
          means: 'One concept at a time: answer, look, rate yourself.',
          leadsTo: {},
        } as const,
      ]
    : []),
  {
    name: 'Concept',
    example: 'Pod',
    means: `One thing that you ${IS_PRACTICED ? 'learn or practice' : 'want to keep'}. Everything is about concepts.`,
    leadsTo: { Page: 'has one' },
  },
  {
    name: 'Topic',
    example: 'K8s',
    means: 'What a concept is about. Topics are a tree.',
    leadsTo: { Concept: 'describes' },
  },
  {
    name: 'Field',
    example: 'Priority: high',
    means: 'Everything else about a concept, such as its priority.',
    leadsTo: { Concept: 'describes' },
  },
  {
    name: 'Line',
    example: 'uses',
    means: 'How two concepts relate: a solid arrow in a knowledge graph.',
    leadsTo: { Concept: 'joins two' },
  },
  {
    name: 'Page',
    example: 'inside of Pod',
    means: `The inside of a concept.${IS_PRACTICED ? ' For a question, it is the answer.' : ''}`,
    leadsTo: { Block: 'has many' },
  },
  {
    name: 'Block',
    example: 'text, picture',
    means: 'One piece of a page: a text, a picture, code or a drawing.',
    leadsTo: { Drawing: 'can be a', Note: '' },
  },
  {
    name: 'Drawing',
    example: 'a graph',
    means: (
      <>
        A <DrawingNames />, on one page.
      </>
    ),
    leadsTo: { Node: 'has many' },
  },
  {
    name: 'Node',
    example: '“Ingress”',
    means: 'An item in a drawing: text that can point to a concept.',
    leadsTo: { Concept: 'can be a', Note: 'can have' },
  },
  {
    name: 'Note',
    example: 'hover to see it',
    means: 'A small text on anything on a page or in a drawing.',
    leadsTo: {},
  },
];

/** His own rule (2027-01-02). He wants to see it first. */
const KINDS_OF_PAGE: readonly KindOfPage[] = [
  {
    what: (
      <>
        <b>Big and good.</b> Open it to {IS_PRACTICED ? 'learn' : 'read'}.
      </>
    ),
    priority: 'high',
    statuses: ['learning', 'solid'],
  },
  {
    what: (
      <>
        <b>Big but messy.</b> Fix it, or move what it knows elsewhere.
      </>
    ),
    priority: 'high',
    statuses: ['editing'],
  },
  {
    what: (
      <>
        <b>Normal.</b> Every new concept.
      </>
    ),
    priority: 'medium',
    statuses: [],
  },
  {
    what: (
      <>
        <b>Not needed any more.</b> Maybe delete it later.
      </>
    ),
    priority: 'low',
    statuses: [],
  },
];

const STATUSES: Readonly<Record<Status, string>> = {
  new: 'almost empty',
  editing: 'not enough yet',
  learning: IS_PRACTICED ? 'enough to practice' : 'enough to learn from',
  solid: 'perfect',
};

/** By the kind of drawing, or the type of the block. */
const DIAGRAMS: Readonly<Record<string, string>> = {
  graph: 'How concepts relate. Only here, arrows are lines.',
  mindmap: 'The ideas inside of one thing, as a tree.',
  excalidraw: 'Anything free: boxes, sketches.',
  mermaid: 'Steps between systems, as code. An AI can write it.',
};

const Key = ({ of: name }: { of: keyof typeof SHORTCUTS }) => (
  <Kbd>{formatShortcut(SHORTCUTS[name].keys)}</Kbd>
);

interface Chapter {
  /** Its address: `/settings/how-it-works#signs`. */
  id: string;
  /** Addresses of chapters from before, whose subject is here now. */
  formerly?: readonly string[];
  title: string;
  Content: ComponentType;
}

const WAYS: readonly (readonly [what: string, way: ReactNode])[] = [
  ['See all lines of a concept', 'Menu → Explore. Or the compass in the search.'],
  ['Give another name, like “K8s”', '“+” beside its fields → Other names'],
  ['Make my own field', '“+” after the last column → New field'],
  ['Put choices into an order', 'Drag them in their list. Sorting follows it.'],
  ['Set what new concepts get', 'Right-click a column → New concepts get'],
  ['Filter with “and”, “or”, “not”', 'Advanced'],
  ['Find what I do not use', 'Advanced → Used in, is equal to, 0'],
  ['Correct a date', 'Click it in the table'],
  ...(IS_PRACTICED
    ? ([['Correct a result', '“Back”. Or later, under Practiced on its page.']] as const)
    : []),
  ['See an old version', 'Menu → Version history, also for drawings'],
  ['Make a template', '“+ New” → Template. Empty pages offer it.'],
  [
    'Write a note',
    <>
      Select words → <Key of="addNote" />. For a block: ⠿ → Add note.
    </>,
  ],
  ['Show a page to somebody else', 'Menu → Share. It always shows what is saved.'],
  ['See everything that is public', 'Render → Public'],
  ['Copy a link to a block', '⠿ beside it → Copy link'],
  ['Add Mermaid', 'Paste its code. Right-click it → Change code.'],
  [
    'Get back what I deleted',
    <>
      <Key of="undo" />, or the <To to={routes.trash}>trash</To>
    </>,
  ],
  [
    'Undo what an AI did',
    <To key="ai" to={routes.aiActivity()}>
      AI activity
    </To>,
  ],
  [
    'Find a key',
    <To key="keys" to={routes.settings('shortcuts')}>
      Shortcuts
    </To>,
  ],
];

/** In the order in which they are shown. */
export const CHAPTERS: readonly Chapter[] = [
  {
    id: 'priority',
    title: 'Priority and status',
    Content: () => <KindsOfPage kinds={KINDS_OF_PAGE} />,
  },
  {
    id: 'words',
    formerly: ['in-short', 'concepts', 'later'],
    title: 'The words',
    Content: () => <WordsPicture words={WORDS} />,
  },
  {
    id: 'signs',
    formerly: ['lines', 'notes'],
    title: 'Signs',
    Content: () => (
      <Pairs
        rows={[
          [<NotedWords key="words">dotted words</NotedWords>, 'A note. Hover to read it.'],
          [
            <span key="dot" role="img" aria-label="Dot">
              <Dot tone="gray" />
            </span>,
            'A note on a block, a node or an arrow.',
          ],
          [
            <ConceptNode key="concept">Pod</ConceptNode>,
            'This node is a concept. A click on ↗ opens its page.',
          ],
          [<Arrow key="solid" />, 'A line. Every graph with both concepts shows it.'],
          [
            <Arrow key="dashed" isDashed />,
            'Only drawn: one end is text. With two concepts, it becomes a line.',
          ],
        ]}
      />
    ),
  },
  {
    id: 'status',
    formerly: ['practice'],
    title: IS_PRACTICED ? 'Status and practice' : 'Status',
    Content: () => (
      <div className="@container">
        <div className="grid gap-x-8 gap-y-4 @lg:grid-cols-2">
          <div>
            <p className="mb-1 text-base text-fg-faint">
              {IS_PRACTICED ? 'Status: how' : 'How'} good the page is
            </p>
            <StatusMeanings meanings={STATUSES} />
          </div>
          {IS_PRACTICED && (
            <div>
              <p className="mb-1 text-base text-fg-faint">
                Last result: when “{ORDER_LABELS.random}” shows it again
              </p>
              <ComesBack
                forgotten={[
                  `${Math.round(FORGOTTEN_AFTER_DAYS / 30)} months`,
                  'counts as “not practiced”',
                ]}
              />
            </div>
          )}
        </div>
        {IS_PRACTICED && (
          <p className="mt-2 text-base text-fg-muted">
            <b>“{ORDER_LABELS.weak}”</b> is for the days before an interview. It leaves nothing out.
          </p>
        )}
      </div>
    ),
  },
  {
    id: 'drawings',
    title: 'Which drawing to use',
    Content: () => <Diagrams meanings={DIAGRAMS} />,
  },
  {
    id: 'how',
    formerly: ['own-fields', 'folders', 'pages', 'shortcuts'],
    title: 'How do I …',
    Content: () => (
      <>
        <p className="mb-1 text-base text-fg-faint">
          “Menu” is a right-click on a concept, or “…” on its page.
        </p>
        <Pairs isWordy rows={WAYS} />
      </>
    ),
  },
  {
    id: 'rules',
    formerly: ['topics', 'deleting', 'ai'],
    title: 'Rules that surprise',
    Content: () => (
      <ul>
        <li>
          <b>No two concepts have the same name,</b> and other names count. A copy becomes “Kafka
          (2)”.
        </li>
        <li>
          <b>Tech and Life share only the kinds of line.</b> A change of them counts in both.
        </li>
        <li>
          <b>A topic in a filter</b> also finds everything below it.
        </li>
        <li>
          <b>A new concept</b> gets what the filter asks for.
        </li>
        <li>
          <b>Templates</b> are only in a table view that asks for the type “template”.
        </li>
        <li>
          <b>Other words on a node</b> do not rename its concept.
        </li>
        <li>
          <b>When a node becomes a new concept,</b> its note becomes the first text of the page.
        </li>
        <li>
          <b>A link with “@”</b> is no line.
        </li>
        <li>
          <b>Deleting a line</b> deletes it in every graph. “Hide here” does not.
        </li>
        <li>
          <b>Deleting a concept with a drawing</b> asks what goes along. What is used elsewhere
          stays.
        </li>
        <li>
          <b>Deleting a topic, a folder or a table view</b> deletes no concept.
        </li>
        <li>
          <b>A graph on a shared page</b> shows others every line between its concepts, with its
          note, wherever you draw it.
        </li>
        <li>
          <b>A page in Render is private</b> and remembers what you tick, until you make it public.
        </li>
        <li>
          <b>Only you, no AI:</b> draw, share and delete for good. It changes the rest when you ask
          it to.
        </li>
      </ul>
    ),
  },
];
