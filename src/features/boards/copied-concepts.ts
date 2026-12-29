import { useEntities } from '@/data';
import { COLORS, NODE_SHAPES, type CopiedConcepts, type PastedConcepts } from '@/domain';
import { plural } from '@/shared/lib/format';
import { z } from '@/shared/lib/persisted-store';
import { toast } from '@/shared/ui/toast';

/** In the clipboard next to the titles, which every other program understands. */
const FORMAT = 'application/x-haostudy-concepts';

/** Any website can put something with this name into the clipboard. */
const copied: z.ZodType<CopiedConcepts> = z.object({
  nodes: z
    .array(
      z.object({
        conceptId: z.string(),
        x: z.number(),
        y: z.number(),
        width: z.number().positive(),
        height: z.number().positive(),
        shape: z.enum(NODE_SHAPES),
        color: z.enum(COLORS).nullable(),
      }),
    )
    .min(1),
  hiddenRelationshipIds: z.array(z.string()),
});

export function writeCopied(data: DataTransfer, concepts: CopiedConcepts): void {
  const { concepts: all } = useEntities.getState();
  const titles = concepts.nodes.map(({ conceptId }) => all.get(conceptId)?.title ?? '');
  data.setData('text/plain', titles.join('\n'));
  data.setData(FORMAT, JSON.stringify(concepts));
}

/** Null when something else was copied. */
export function readCopied(data: DataTransfer): CopiedConcepts | null {
  try {
    return copied.parse(JSON.parse(data.getData(FORMAT)));
  } catch {
    return null;
  }
}

/** Says why something that was copied has not appeared. */
export function tellAboutPasted({ present, missing }: PastedConcepts): void {
  const were = (count: number) => `${plural(count, 'concept')} ${count === 1 ? 'was' : 'were'}`;
  const deleted = missing > 0 ? `${were(missing)} deleted since, and left out.` : '';
  if (present.length > 0) {
    const stayed = present.length === 1 ? 'It stays where it is.' : 'They stay where they are.';
    toast({
      id: 'pasted',
      title: `${were(present.length)} on this board already`,
      description: [stayed, deleted].join(' ').trim(),
    });
  } else if (deleted) toast({ id: 'pasted', title: deleted.slice(0, -1) });
}
