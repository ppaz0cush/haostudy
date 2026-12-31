import { copyContent } from '@/data';
import {
  addBoxNotes,
  noteLink,
  noteOfLink,
  type BoxNote,
  type Diagram,
  type DocBlock,
} from '@/domain';
import { keepPastedLinks, type PasteLinks } from '@/features/drawings';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';
import type { TextAccess } from './text-access';

type CopiedNote = Pick<BoxNote, 'key' | 'title' | 'blocks'>;

/**
 * The clipboard of a drawing only has the links of its boxes. What they are about is remembered here when something is copied, for every tab and workspace,
 * because a note can only be found within its own diagram.
 */
const useCopied = createPersistedStore<{ notes: readonly CopiedNote[] }>(
  'copied-notes',
  {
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

export const rememberNotes = ({ notes }: Diagram): void =>
  useCopied.setState({ notes: notes.map(({ key, title, blocks }) => ({ key, title, blocks })) });

/** Within a diagram, boxes share their note. In another one, they get a copy of it. */
export async function pasteIntoDiagram(
  links: Parameters<PasteLinks>[0],
  { change }: TextAccess,
  diagram: Diagram,
): ReturnType<PasteLinks> {
  const result = new Map<string, string | null>();
  const copies: CopiedNote[] = [];
  for (const link of links) {
    const key = noteOfLink(link);
    if (!key) continue;
    if (diagram.notes.some((note) => note.key === key)) {
      result.set(link, link);
      continue;
    }
    const note = useCopied.getState().notes.find((one) => one.key === key);
    if (!note) continue;
    const copy = { key: crypto.randomUUID(), title: note.title };
    copies.push({ ...copy, blocks: await copyContent(note.blocks) });
    result.set(link, noteLink(copy.key));
  }
  if (copies.length > 0) change?.(null, (blocks) => addBoxNotes(blocks, diagram.id, copies));
  const others = await keepPastedLinks(links.filter((link) => !result.has(link)));
  return new Map([...result, ...others]);
}
