import { copyContent } from '@/data';
import {
  addBoxNotes,
  isSameContent,
  noteLink,
  noteOfLink,
  type BoxNote,
  type Diagram,
  type DocBlock,
  type Id,
} from '@/domain';
import { keepPastedLinks, type PasteLinks } from '@/features/drawings';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';
import type { TextAccess } from './text-access';

type CopiedNote = Pick<BoxNote, 'key' | 'title' | 'blocks'>;

/**
 * The clipboard of a drawing only has the links of its boxes. What they are about is remembered here when something is copied, for every tab and workspace,
 * because a note can only be found within its own diagram.
 */
const useCopied = createPersistedStore<{
  /** The diagram that they are from. A copy of it has the same keys, but notes of its own. */
  diagramId: Id | null;
  notes: readonly CopiedNote[];
}>(
  'copied-notes',
  {
    diagramId: z.string().nullable().catch(null),
    notes: z
      .array(
        z.object({
          key: z.string(),
          title: z.string(),
          blocks: z.array(z.custom<DocBlock>((block) => typeof block === 'object')),
        }),
      )
      .catch([]),
  },
  { syncTabs: true, isShared: true },
);

export const rememberNotes = ({ id, notes }: Diagram): void =>
  useCopied.setState({
    diagramId: id,
    notes: notes.map(({ key, title, blocks }) => ({ key, title, blocks })),
  });

/** Copies have the same words under other ids. A drawing in them is a copy as well, so it makes a difference. */
const withoutIds = ({ type, props, content, children }: DocBlock): object => ({
  type,
  props,
  content,
  children: children.map(withoutIds),
});

const isSameNote = (a: CopiedNote, b: CopiedNote): boolean =>
  a.title === b.title && isSameContent(a.blocks.map(withoutIds), b.blocks.map(withoutIds));

/** Within a diagram, boxes share their note. In another one, they get a copy of it. */
export async function pasteIntoDiagram(
  links: Parameters<PasteLinks>[0],
  { change }: TextAccess,
  diagram: Diagram,
): ReturnType<PasteLinks> {
  const result = new Map<string, string | null>();
  const copies: CopiedNote[] = [];
  const copied = useCopied.getState();
  for (const link of links) {
    const key = noteOfLink(link);
    if (!key) continue;
    const present = diagram.notes.find((note) => note.key === key);
    const note = copied.notes.find((one) => one.key === key);
    if (present && (!note || copied.diagramId === diagram.id || isSameNote(present, note))) {
      result.set(link, link);
      continue;
    }
    if (!note) continue;
    const copy = { key: crypto.randomUUID(), title: note.title };
    copies.push({ ...copy, blocks: await copyContent(note.blocks) });
    result.set(link, noteLink(copy.key));
  }
  if (copies.length > 0) change?.(null, (blocks) => addBoxNotes(blocks, diagram.id, copies));
  const others = await keepPastedLinks(links.filter((link) => !result.has(link)));
  return new Map([...result, ...others]);
}
