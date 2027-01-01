import { flushSync } from 'react-dom';
import { transact, type Contents } from '@/data';
import { makeConcept, withLinkAt, type DocBlock, type Id, type NotePlace, type Tx } from '@/domain';
import { routes } from '@/navigation';
import type { createAppSteps } from './app-steps';
import type { DocumentEditor } from './editor-schema';

interface TextStep {
  label: string;
  change: (tx: Tx, contents: Contents, documentId: Id) => void;
}

/**
 * What is made in a text together with records, such as a question with its line. It is one step of the general history, which the editor takes back at its turn, and so does Ctrl+Z
 * everywhere else. The editor gets the text like one that was changed elsewhere.
 */
export interface TextSteps {
  run: (step: TextStep) => void;
  /** Puts a block where the cursor is, or at the block `at` if that is still there. He goes on writing below it. */
  putBlock: (label: string, make: (tx: Tx, contents: Contents) => DocBlock, at?: Id) => void;
  /** Puts blocks where the cursor is. An empty line stays as the first one in which nothing is written yet. Returns them as they are in the text. */
  putBlocks: (label: string, make: (tx: Tx, contents: Contents) => DocBlock[]) => DocBlock[];
  /** Words become a link to a concept. Their note stays with them. */
  linkWords: (place: Required<NotePlace>, conceptId: Id) => void;
  /** Words become a link to a new concept with this name. The note that they have becomes the beginning of its page. */
  makeConcept: (place: Required<NotePlace>, name: string, note: string) => void;
}

export function createTextSteps(
  editor: DocumentEditor,
  appSteps: ReturnType<typeof createAppSteps>,
  /** Whose text it is, and how to store it as it is right now. */
  given: { ownerId: Id; store: () => Id },
): TextSteps {
  const run = ({ label, change }: TextStep) => {
    const documentId = given.store();
    // The editor shows it before anybody can go on typing.
    flushSync(() => transact({ label }, (tx, contents) => change(tx, contents, documentId)));
    appSteps.add();
  };
  return {
    run,
    putBlock(label, make, place) {
      const at = (place && editor.getBlock(place)) || editor.getTextCursorPosition().block;
      const line: DocBlock = {
        id: crypto.randomUUID(),
        type: 'paragraph',
        props: {},
        content: [],
        children: [],
      };
      run({
        label,
        change: (tx, contents, documentId) => {
          const block = make(tx, contents);
          contents.write(documentId, (blocks) =>
            // Above an empty line, in which the cursor stays.
            putAt(blocks, at.id, (present) =>
              isEmptyLine(present) ? [block, present] : [present, block, line],
            ),
          );
        },
      });
      if (editor.getBlock(line.id)) editor.setTextCursorPosition(line.id);
    },
    putBlocks(label, make) {
      const { block: at } = editor.getTextCursorPosition();
      let put: DocBlock[] = [];
      run({
        label,
        change: (tx, contents, documentId) => {
          put = make(tx, contents);
          contents.write(documentId, (blocks) =>
            putAt(blocks, at.id, (present) => {
              if (!isEmptyLine(present)) return [present, ...put];
              const index = put.findIndex(isEmptyLine);
              // The steps of the editor that were made in the line can still be taken back then.
              put =
                index < 0 ? [...put, present] : put.with(index, { ...put[index]!, id: present.id });
              return put;
            }),
          );
        },
      });
      return put;
    },
    linkWords: (place, conceptId) =>
      run({
        label: 'Point to a concept',
        change: (_, contents, documentId) =>
          contents.write(documentId, (blocks) =>
            withLinkAt(blocks, place, routes.concept(conceptId), { keepsNote: true }),
          ),
      }),
    makeConcept: (place, name, note) =>
      run({
        label: 'Make a concept',
        change: (tx, contents, documentId) => {
          const made = makeConcept(tx, { text: name, note, pageOf: given.ownerId });
          contents.write(documentId, (blocks) =>
            withLinkAt(blocks, place, made.link, { keepsNote: !made.isNew }),
          );
          if (made.document) contents.addText(made.document);
        },
      }),
  };
}

export const isEmptyLine = ({ type, content, children }: DocBlock): boolean =>
  type === 'paragraph' && Array.isArray(content) && content.length === 0 && children.length === 0;

/** What a block becomes, wherever it is. Everything comes at the end if it is gone. */
function putAt(
  blocks: readonly DocBlock[],
  at: Id,
  replace: (present: DocBlock) => DocBlock[],
): readonly DocBlock[] {
  const put = (list: readonly DocBlock[]): readonly DocBlock[] => {
    const index = list.findIndex(({ id }) => id === at);
    if (index >= 0) return list.toSpliced(index, 1, ...replace(list[index]!));
    for (const [inside, parent] of list.entries()) {
      const children = put(parent.children);
      if (children !== parent.children) {
        return list.with(inside, { ...parent, children: [...children] });
      }
    }
    return list;
  };
  const next = put(blocks);
  const last = blocks.at(-1);
  return next === blocks && last ? [...blocks.slice(0, -1), ...replace(last)] : next;
}
