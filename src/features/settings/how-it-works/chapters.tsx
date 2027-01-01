import type { ComponentType, ReactNode } from 'react';
import {
  FORGOTTEN_AFTER_DAYS,
  IDEA_TYPE_ID,
  QUESTION_TYPE_ID,
  TEMPLATE_TYPE_ID,
  WIKI_TYPE_ID,
  type FieldHolds,
  type Id,
  type Status,
  type TablePracticeOrder,
} from '@/domain';
import { PriorityBadge, ResultBadge, StatusBadge } from '@/features/fields';
import { routes } from '@/navigation';
import { IS_PRACTICED } from '@/shared/config/space';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { Kbd } from '@/shared/ui/Kbd';
import { Dot } from '@/shared/ui/Tag';
import {
  Blocks,
  ComesAgain,
  DrawingNames,
  FieldKinds,
  Keys,
  PracticeOrders,
  ReadyMadeFields,
} from './from-the-app';
import { Steps, Table, To } from './parts';
import { DeletingPicture, LinesPicture, Node, NotedWords, TopicPicture } from './pictures';
import { WordsPicture, type Word } from './WordsPicture';

/**
 * What “How it works” says. These sentences are for the user, who does not read code and whose English is simple, and they stand nowhere else: when something works in another
 * way than before, change them here. Short sentences, the words of the app, only what is true today, and nothing about how it is built.
 *
 * What the app knows itself is not written here but comes from it (`from-the-app.tsx`), and here is only what it means. Something new appears there by itself, without a meaning
 * until it gets one here. In Life, nothing is said about what only Tech has: `IS_PRACTICED`.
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
    means: 'One item on the left side. It has table views, and can have other folders in it.',
    leadsTo: { 'Table view': '' },
  },
  {
    name: 'Table view',
    example: 'Everything',
    means: 'A list of concepts with its own filter, sorting and columns. A tab in a folder.',
    leadsTo: { Practice: '', Concept: 'shows many' },
  },
  ...(IS_PRACTICED
    ? [
        {
          name: 'Practice',
          example: 'one by one',
          means:
            'Going through a table view one concept at a time: answer, look at the page, rate yourself.',
          leadsTo: {},
        } as const,
      ]
    : []),
  {
    name: 'Concept',
    example: 'Pod',
    means: `One thing that you ${IS_PRACTICED ? 'learn or practice' : 'want to keep'}. It has a name, a page, topics and fields. Everything else is about concepts.`,
    leadsTo: { Page: 'has one' },
  },
  {
    name: 'Topic',
    example: 'K8s',
    means: 'What a concept is about. Topics are a tree, and a concept can have several.',
    leadsTo: { Concept: 'describes' },
  },
  {
    name: 'Field',
    example: 'Priority: high',
    means:
      'Everything else about a concept, shown as a column: type, status, priority, or your own.',
    leadsTo: { Concept: 'describes' },
  },
  {
    name: 'Line',
    example: 'uses',
    means:
      'How two concepts relate. You see it as a solid arrow in a knowledge graph. Only you make it. Its kinds are the same in Tech and Life.',
    leadsTo: { Concept: 'joins two' },
  },
  {
    name: 'Page',
    example: 'inside of Pod',
    means: `The inside of a concept: a list of blocks.${IS_PRACTICED ? ' For a question, it is the answer.' : ''}`,
    leadsTo: { Block: 'has many' },
  },
  {
    name: 'Block',
    example: 'text, picture',
    means: 'One piece of a page, such as a text, a picture, code or a drawing.',
    leadsTo: { Drawing: 'can be a', Note: '' },
  },
  {
    name: 'Drawing',
    example: 'a graph',
    means: (
      <>
        A <DrawingNames or />. It lives on one page. Only you change it.
      </>
    ),
    leadsTo: { Node: 'has many' },
  },
  {
    name: 'Node',
    example: '“Ingress”',
    means: 'One item in a drawing. It is text, and can have a note and point to one concept.',
    leadsTo: { Concept: 'can be a', Note: 'can have' },
  },
  {
    name: 'Note',
    example: 'hover to see it',
    means: 'A small text on anything in a page or drawing. You see it when you hover.',
    leadsTo: {},
  },
];

const TYPES: Readonly<Record<Id, string>> = {
  [IDEA_TYPE_ID]: 'one thing to understand',
  [WIKI_TYPE_ID]: 'a long text about something big',
  [QUESTION_TYPE_ID]: 'the name is the question, and the page is the answer',
  [TEMPLATE_TYPE_ID]: 'a page that new pages can start with',
};

const STATUSES: Readonly<Record<Status, string>> = {
  new: 'almost empty',
  editing: 'not enough yet',
  learning: IS_PRACTICED ? 'enough to practice' : 'enough to learn from',
  solid: 'perfect',
};

/** By `TableField.name`. */
const FIELDS: Readonly<Record<string, { says: string; by: string }>> = {
  otherNames: {
    says: 'What it is called as well: “K8s” for “Kubernetes”. You find it by each of them.',
    by: 'you or AI',
  },
  type: { says: 'What it is. You can add your own, for example “book”.', by: 'you or AI' },
  topics: { says: 'What it is about.', by: 'you or AI' },
  status: { says: 'How good the page is.', by: 'you' },
  priority: { says: 'How important it is.', by: 'you or AI' },
  result: { says: 'How well you knew it.', by: 'Practice' },
  practiced: { says: 'When you practiced it last.', by: 'Practice' },
  missed: { says: 'Your quick note: what you did not remember.', by: 'you' },
  usedIn: { says: 'In how many drawings, links and lines it appears.', by: 'the app' },
  updated: { says: 'When it was last changed.', by: 'the app' },
  created: { says: 'When it was made.', by: 'the app' },
};

const FIELD_EXAMPLES: Readonly<Record<FieldHolds, string>> = {
  choices: 'Kind: theory, trade-off, realworld',
  text: 'Source: a talk of a friend',
  number: 'Minutes: 15',
  date: 'Deadline: 20 March',
};

/** By the id of the `PageBlock`. */
const BLOCKS: Readonly<Record<string, string>> = {
  graph: 'A drawing, for how concepts relate.',
  mindmap: 'A drawing, for the ideas inside of a topic.',
  excalidraw: 'A drawing, for anything free.',
  mermaid: 'A diagram as code, for the steps between systems. An AI can write it for you.',
  question: 'Makes a new question, and joins it to this page with a line.',
};

const ORDERS: Readonly<Record<TablePracticeOrder, { isFor: string; does: ReactNode }>> = {
  random: {
    isFor: 'every day',
    does: (
      <>
        Mixes everything, but leaves out what you just practiced. <ComesAgain />
      </>
    ),
  },
  weak: {
    isFor: 'the days before an interview',
    does: 'Your weakest topics first, and in them the weakest concepts. Nothing is left out.',
  },
};

interface Chapter {
  /** Its address: `/settings/how-it-works#lines`. */
  id: string;
  title: string;
  Content: ComponentType;
}

const PRACTICE: Chapter = {
  id: 'practice',
  title: 'Practice',
  Content: () => (
    <>
      <p>
        “Practice” is a button on every table view. It shows the same concepts, but one at a time
        and with the page hidden. It works for every type, so also for system design.
      </p>
      <Steps
        steps={[
          'see the name',
          'answer in your mind',
          'Show answer',
          'write what you missed',
          'No, Partly or Good',
        ]}
      />
      <PracticeOrders meanings={ORDERS} />
      <ul>
        <li>
          <b>You stop whenever you want.</b> Every answer is saved at once. There is no plan and no
          reminder.
        </li>
        <li>
          <b>You can look at something else meanwhile.</b> The left side shows how far you are, and
          a click there goes on.
        </li>
        <li>
          <b>After {Math.round(FORGOTTEN_AFTER_DAYS / 30)} months,</b> an old result counts as “not
          practiced”.
        </li>
        <li>
          <b>“Missed” and the priority</b> show only after the answer, because they would be a hint.
        </li>
        <li>
          <b>“Back” corrects the last one.</b> At the end, you can repeat what was not good.
        </li>
        <li>A table view remembers its order. Every result stays on the page of the concept.</li>
        <li>
          <Kbd>{formatShortcut(SHORTCUTS.reveal.keys)}</Kbd> shows the answer, and <Kbd>1</Kbd>{' '}
          <Kbd>2</Kbd> <Kbd>3</Kbd> rate it.
        </li>
      </ul>
    </>
  ),
};

/** In the order in which they are read. Each has at most one picture or table, and a few short sentences. */
export const CHAPTERS: readonly Chapter[] = [
  {
    id: 'in-short',
    title: 'In short',
    Content: () => (
      <ul>
        <li>
          <b>Everything is a concept.</b>{' '}
          {IS_PRACTICED ? 'An idea, a question and a wiki are' : 'An idea and a wiki are'} the same
          thing, with another type.
        </li>
        <li>
          <b>Topics say what it is about, and fields say everything else.</b> You can make your own
          fields.
        </li>
        <li>
          <b>Folders and table views find things.</b> They only show concepts and hold none, so you
          can delete them without losing anything.
        </li>
        <li>
          <b>Each concept has one page.</b> Text, drawings and notes are on it.
        </li>
        <li>
          <b>Drawings start as plain text.</b> You point a node to a concept only when it is worth
          it, so your lists stay clean.
        </li>
        {IS_PRACTICED && (
          <li>
            <b>Practice is a button on a table view.</b>
          </li>
        )}
        <li>
          <b>Tech and Life are separate.</b> Each has its own folders, topics and fields. Nothing in
          one finds or links to the other. Only the kinds of line are the same in both.
        </li>
      </ul>
    ),
  },
  {
    id: 'words',
    title: 'The words',
    Content: () => (
      <>
        <p>
          Follow the blue arrows from Concept: you can go around as often as you want. Click a card
          to see only what belongs to it.
        </p>
        <WordsPicture words={WORDS} />
      </>
    ),
  },
  {
    id: 'concepts',
    title: 'Concepts and fields',
    Content: () => (
      <>
        <p>
          Only the name of a concept is required, and it can have several lines. Two concepts never
          share a name, and their other names count as well. If you type one that exists, the field
          says so and opens it for you. A copy, and what comes back from the trash, gets a number:
          “Kafka (2)”. These fields are always there:
        </p>
        <ReadyMadeFields meanings={FIELDS} types={TYPES} statuses={STATUSES} />
        <ul>
          {IS_PRACTICED && (
            <li>
              <b>Status and Last result are not the same.</b> Status is about the page, and Last
              result is about your memory.
            </li>
          )}
          <li>
            <b>You can change the type at any time.</b> The page stays.
          </li>
          <li>
            <b>You can hide these fields,</b> but not delete them, because the app needs them.
          </li>
          <li>
            <b>On the page of a concept,</b> you see all fields that have a value.
          </li>
          <li>
            <b>You can correct dates.</b> Click one in a table, or choose “Created and modified” in
            the menu of a concept.
            {IS_PRACTICED && ' “Practiced” is the date of the last result.'}
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'own-fields',
    title: 'Your own fields',
    Content: () => (
      <>
        <p>
          Click “+” after the last column, choose “New field”, give it a name, and choose what it
          holds. You can filter and sort by it at once.
        </p>
        <FieldKinds examples={FIELD_EXAMPLES} />
        <ul>
          <li>
            <b>A field belongs to the whole workspace,</b> and its value belongs to the concept. So
            a concept has the same “Minutes” in every table view.
          </li>
          <li>
            <b>Each table view has its own columns.</b> A new field appears only where you made it.
            You can turn the column on in the others, too.
          </li>
          <li>
            <b>You can filter by a column that is hidden.</b>
          </li>
          <li>
            <b>The order of choices is the order of sorting.</b> Drag one in its list to change it.
          </li>
          <li>
            You rename, move and delete fields and types in{' '}
            <To to={routes.settings('fields')}>Fields</To>.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'topics',
    title: 'Topics',
    Content: () => (
      <>
        <p>
          A topic is only a label: a name and a color, and no page. Topics can be inside other
          topics, as deep as you want, and a concept can have several.
        </p>
        <TopicPicture
          topics={{
            Java: { Multithread: { 'Virtual threads': {} }, Spring: {} },
            Kafka: { Consumer: {}, Partition: {} },
          }}
          concept="Reading Kafka in Spring"
          given={['Spring', 'Consumer']}
        />
        <ul>
          <li>
            <b>You give only the nearest topic.</b> The filter “Java” also finds everything below
            Java.
          </li>
          <li>
            <b>The concept above is in Java and in Kafka,</b> but it exists once, and no table shows
            it twice.
          </li>
          <li>
            <b>If you move “Multithread”,</b> everything below it goes with it.
          </li>
          <li>
            <b>If you delete a topic,</b> no concept is lost. Its concepts get the topic above it.
          </li>
          <li>A concept that you make in a drawing gets the topics of that page.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'folders',
    title: 'Folders and table views',
    Content: () => (
      <>
        <p>
          The left side has only folders. A folder has table views as tabs, and can have other
          folders in it. You can rename, move and delete everything there.
        </p>
        <Table
          head={['Table view', 'Filter', 'Sorting']}
          rows={[
            ['Everything', 'none', 'name'],
            ...(IS_PRACTICED
              ? [
                  [
                    'Daily',
                    <span key="daily">
                      type is question, status is <StatusBadge status="learning" /> or{' '}
                      <StatusBadge status="solid" />
                    </span>,
                    'priority',
                  ],
                  [
                    'Kafka weak',
                    <span key="weak">
                      topic is Kafka, last result is <ResultBadge result="no" /> or{' '}
                      <ResultBadge result="partly" />
                    </span>,
                    'last result',
                  ],
                ]
              : [
                  [
                    'Important',
                    <span key="important">
                      priority is <PriorityBadge priority="high" />
                    </span>,
                    'status',
                  ],
                ]),
            [
              'Clean up',
              <span key="clean">
                used in 0 places, status is <StatusBadge status="new" />
              </span>,
              'oldest first',
            ],
          ]}
        />
        <ul>
          <li>
            <b>A table view only shows concepts.</b> If you delete it or its folder, no concept is
            lost.
          </li>
          <li>
            <b>The filter has simple buttons for every day.</b> “More” has all other fields, also
            your own. “Advanced” has and, or, not and groups.
          </li>
          <li>
            <b>A new concept gets what the filter asks for,</b> for example the topic Kafka. For the
            rest, right-click a column and choose “New concepts get”.
          </li>
          <li>
            <b>A folder gives no filter</b> to what is in it. Its place is only for order.
          </li>
          <li>
            <b>Templates</b> appear only in a table view that asks for the type “template”.
          </li>
          <li>
            <b>A click on a name</b> opens the page on the right. It can also fill the window.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'pages',
    title: 'Pages',
    Content: () => (
      <>
        <p>Each concept has one page. It is a list of blocks. You add one with “/”:</p>
        <Blocks
          ready={[
            ['Text', 'Also headings, lists, quotes, code and tables.'],
            ['Picture or file', 'You can also paste it.'],
          ]}
          meanings={BLOCKS}
        />
        <ul>
          <li>
            <b>A drawing opens on the full screen.</b> Mermaid is only a label on the page, with the
            name that you gave it. A click on it opens the diagram in a new tab, at mermaid.live.
          </li>
          <li>
            <b>You can paste Mermaid straight onto the page,</b> as the code or as a link of
            mermaid.live. Right-click the label to change the code. If an AI made a typical mistake,
            it is repaired when the diagram opens. Your code stays as you pasted it.
          </li>
          <li>
            <b>“@” makes a link to another concept.</b> It is a normal link, not a line, and shows
            nothing on hover.
          </li>
          <li>
            <b>Colors are the same everywhere:</b> for words, blocks and table cells you choose from
            the same ten as for topics, lines and nodes.
          </li>
          <li>
            <b>Older versions are kept.</b> An old page comes back with its notes and drawings. Each
            drawing has older versions of its own, too.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'drawings',
    title: 'Drawings',
    Content: () => (
      <>
        <p>
          You can draw a <DrawingNames or />. A drawing always lives on one page. Its nodes only
          point to concepts, so the same concept can be in many drawings. A node works the same in
          all of them:
        </p>
        <Table
          head={['You see', 'It is', 'When you hover']}
          rows={[
            [<Node key="text">Cluster</Node>, 'only text. It is in no list.', 'nothing'],
            [
              <Node key="note" hasNote>
                Cluster
              </Node>,
              'text with a note',
              'you see the note',
            ],
            [
              <Node key="concept" isConcept>
                Pod
              </Node>,
              'a concept',
              'nothing',
            ],
            [
              <Node key="both" isConcept hasNote>
                Pod
              </Node>,
              'a concept, with a note for this drawing',
              'you see the note',
            ],
          ]}
        />
        <ul>
          <li>
            <b>Text first.</b> A node is only text until you choose “Point to a concept”. You take
            the concept with its name, another one, or a new one. For a new one, the note of the
            node becomes the first text of the page.
          </li>
          <li>
            <b>A click selects a node.</b> A click on ↗ opens its page on the right.
          </li>
          <li>
            <b>If you change the text of a node,</b> only this node changes, not the name of the
            concept.
          </li>
          <li>
            <b>In a mindmap, every node can have its own color:</b> right-click it. The next node
            that you make, anywhere, gets the color of the one before. “Color everything below too”
            colors the rest of it.
          </li>
          <li>
            <b>A graph can be inside a graph.</b> Point a part to a concept, and draw its details on
            the page of that.
          </li>
        </ul>
        <p>How you learn something new:</p>
        <Steps
          steps={[
            '+ New, Knowledge graph, “K8s”',
            'fill it with text',
            'add notes',
            'point the important ones to concepts',
          ]}
        />
      </>
    ),
  },
  {
    id: 'lines',
    title: 'Lines',
    Content: () => (
      <>
        <p>
          A line says how two concepts relate. It has a kind from a list, such as “uses”, or your
          own words. You see it in knowledge graphs, and on the pages of both concepts.
        </p>
        <LinesPicture
          solid={{ from: 'Service', words: 'uses', to: 'Pod', means: 'Solid: a real line' }}
          dashed={{ from: 'Ingress', to: 'Service', means: 'Dashed: one end is only text' }}
        />
        <ul>
          <li>
            <b>When both ends of a dashed arrow are concepts,</b> it becomes a line.
          </li>
          <li>
            <b>A line appears by itself</b> in every graph that has both concepts.
          </li>
          <li>
            <b>If you delete a line, it is gone in every graph.</b> “Hide here” hides it in only
            one.
          </li>
          <li>Branches in a mindmap and arrows in Excalidraw are never lines.</li>
          <li>
            <b>“Explore” shows a concept with everything that lines lead to.</b> It is in the menu
            of a concept, and at the right of every concept that{' '}
            <Kbd>{formatShortcut(SHORTCUTS.search.keys)}</Kbd> finds.
          </li>
          <li>
            <b>The kinds are the same in Tech and Life.</b> You change them in{' '}
            <To to={routes.settings('relationships')}>Lines</To>, and it counts in both.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'notes',
    title: 'Notes',
    Content: () => (
      <>
        <p>
          A note is a small text that you see when you hover. It never opens a page, and it belongs
          to exactly one place.
        </p>
        <Table
          head={['It can be on', 'You see']}
          rows={[
            [
              'Words on a page, also a part of a word',
              <span key="words">
                a dotted underline: it <NotedWords>repairs</NotedWords> them
              </span>,
            ],
            [
              'A whole block: text, picture, code, drawing',
              <span key="block" className="inline-flex items-center gap-1.5">
                <Dot tone="gray" /> at the side
              </span>,
            ],
            ['A node, an arrow or a line', <Dot key="node" tone="gray" />],
          ]}
        />
        <ul>
          <li>
            <b>It can have</b> several lines, bullet points, numbers, bold, italic, code and links.
          </li>
          <li>
            <b>It can’t have</b> pictures, tables, drawings, “/” or another note.
          </li>
          <li>
            <b>A word has only one note.</b> If you select words where one already has a note, that
            note opens.
          </li>
          <li>
            <b>“Point to a concept” is in a note as well.</b> The words become a link. For a new
            concept, the note becomes the first text of its page.
          </li>
          <li>A concept itself has no note, because it has a page.</li>
          <li>The search finds notes. Copying, moving and undo take them along.</li>
        </ul>
      </>
    ),
  },
  ...(IS_PRACTICED ? [PRACTICE] : []),
  {
    id: 'deleting',
    title: 'Deleting and cleaning up',
    Content: () => (
      <>
        <p>
          Everything that you delete goes to the <To to={routes.trash}>trash</To> and can come back.
          If you delete a concept with a drawing, the app asks what goes along:
        </p>
        <DeletingPicture
          title="Delete “K8s”"
          concepts={[
            { name: 'Pod', says: 'has text', goes: true },
            { name: 'Service', says: 'has a drawing', goes: true },
            { name: 'Kafka', says: 'has text', goes: false, because: 'in a drawing of “Chat”' },
          ]}
        />
        <ul>
          <li>
            <b>What is only used there is chosen.</b> What is also used in another place stays.
          </li>
          <li>
            <b>It looks deeper:</b> if “Service” has a drawing of its own, what is only in there is
            in the list, too.
          </li>
          <li>
            <b>To find what you do not use,</b> choose “Used in is equal to 0” in “Advanced”.
          </li>
          <li>Text in a drawing needs no cleaning, because it goes with its drawing.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'ai',
    title: 'What AI may do',
    Content: () => (
      <>
        <Table
          isPlain
          head={['AI can', 'AI can’t']}
          rows={[
            ['read everything, also what is in a drawing', 'change anything in a drawing'],
            ['make, change and delete concepts and their pages', 'make, change or delete lines'],
            ['write notes and Mermaid diagrams on a page', 'set the status of a concept'],
            [
              'make, change and delete topics, fields, folders and table views',
              IS_PRACTICED ? 'write into “Missed”' : 'delete anything for good',
            ],
            ...(IS_PRACTICED
              ? [
                  [
                    'ask you questions, and note how well you knew it if you ask for that',
                    'change what you practiced in the past, or delete anything for good',
                  ],
                ]
              : []),
          ]}
        />
        <ul>
          <li>
            <b>You can undo everything that an AI did,</b> in{' '}
            <To to={routes.aiActivity()}>AI activity</To>.
          </li>
          <li>
            <b>Only you set the status.</b> An AI can tell you what is missing on a page.
          </li>
          {IS_PRACTICED && (
            <li>
              <b>It can make a question,</b> but not connect it with what it is about, because that
              is a line. Use “Add a line” on one of the two pages.
            </li>
          )}
          <li>
            <b>Nothing goes along unasked.</b> Before it deletes a concept with a drawing, it says
            what is only used there.
          </li>
          <li>
            <b>Only you draw,</b> because arranging shapes takes more computing than the free plan
            of the website allows. If you want a diagram from an AI, ask for Mermaid. It can put
            that on the page itself.
          </li>
          <li>
            You connect an AI in <To to={routes.settings('ai')}>AI access</To>.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'later',
    title: 'Adding things later',
    Content: () => (
      <>
        <p>Everything new plugs into what is there. It changes none of your concepts.</p>
        <Table
          head={['You want', 'It becomes', 'Who makes it']}
          rows={[
            ['a new fact, such as “Company”', 'a field', 'you'],
            ['a new kind of thing, such as “book”', 'a type', 'you'],
            ['something new on a page, such as a map', 'a block', 'an update of the app'],
            [
              'a new diagram, such as a timeline',
              'a drawing, with the same nodes and notes',
              'an update of the app',
            ],
            [
              'a new look, such as a calendar',
              'a way to show a table view',
              'an update of the app',
            ],
            [
              'a new action for many concepts',
              `a button on a table view${IS_PRACTICED ? ', like Practice' : ''}`,
              'an update of the app',
            ],
          ]}
        />
      </>
    ),
  },
  {
    id: 'shortcuts',
    title: 'Shortcuts',
    Content: () => (
      <>
        <p>These help most. All others are in Shortcuts.</p>
        <Keys of={['search', 'newConcept', 'undo', 'closePanel', 'goSettings', 'help']} />
        <p>
          <To to={routes.settings('shortcuts')}>Show all shortcuts</To>
        </p>
      </>
    ),
  },
];
