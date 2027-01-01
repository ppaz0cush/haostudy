import { flushSync } from 'react-dom';
import { transact, type Contents } from '@/data';
import { makeConcept, withLinkAt, type DocBlock, type Id, type NotePlace, type Tx } from '@/domain';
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
  /** Puts a block where the cursor is. He goes on writing below it. */
  putBlock: (label: string, make: (tx: Tx, contents: Contents) => DocBlock) => void;
  /** Words become a concept, and a link to it. The note that they have becomes the beginning of its page. */
  makeConcept: (place: Required<NotePlace>, note: string) => void;
}

export function createTextSteps(
  editor: DocumentEditor,
  appSteps: ReturnType<typeof createAppSteps>,
  /** Whose text it is, and how to store it as it is right now. */
  given: () => { ownerId: Id; store: () => Id },
): TextSteps {
  const run = ({ label, change }: TextStep) => {
    const documentId = given().store();
    // The editor shows it before anybody can go on typing.
    flushSync(() =>
      transact({ label }, (tx, contents) => void change(tx, contents, documentId)),
    );
    appSteps.add();
  };
  return {
    run,
    putBlock(label, make) {
      const { block: at } = editor.getTextCursorPosition();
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
          contents.write(documentId, (blocks) => withBlockAt(blocks, at.id, block, line));
        },
      });
      if (editor.getBlock(line.id)) editor.setTextCursorPosition(line.id);
    },
    makeConcept: (place, note) =>
      run({
        label: 'Make a concept',
        change: (tx, contents, documentId) => {
          const { text } = place.words;
          const { link, document } = makeConcept(tx, { text, note, pageOf: given().ownerId });
          contents.write(documentId, (blocks) => withLinkAt(blocks, place, link));
          if (document) contents.addText(document);
        },
      }),
  };
}

const isEmptyLine = ({ type, content, children }: DocBlock): boolean =>
  type === 'paragraph' && Array.isArray(content) && content.length === 0 && children.length === 0;

/** Above an empty line, in which the cursor stays, and otherwise below, with a new line to go on in. At the end if that block is gone. */
function withBlockAt(
  blocks: readonly DocBlock[],
  at: Id,
  block: DocBlock,
  line: DocBlock,
): readonly DocBlock[] {
  const put = (list: readonly DocBlock[]): readonly DocBlock[] => {
    const index = list.findIndex(({ id }) => id === at);
    const present = list[index];
    if (present) {
      return isEmptyLine(present)
        ? list.toSpliced(index, 0, block)
        : list.toSpliced(index + 1, 0, block, line);
    }
    for (const [inside, parent] of list.entries()) {
      const children = put(parent.children);
      if (children !== parent.children) {
        return list.with(inside, { ...parent, children: [...children] });
      }
    }
    return list;
  };
  const next = put(blocks);
  return next === blocks ? [...blocks, block, line] : next;
}
