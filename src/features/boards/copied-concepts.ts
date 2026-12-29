import { useEntities } from '@/data';
import {
  COLORS,
  NODE_SHAPES,
  type CopiedConcepts,
  type PastedConcepts,
  type Space,
} from '@/domain';
import { SPACE } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import { z } from '@/shared/lib/persisted-store';
import { toast } from '@/shared/ui/toast';

/** In the clipboard next to the titles, which every other program understands. */
const FORMAT = 'application/x-haostudy-concepts';

/** Any website can put something with this name into the clipboard. */
const copied: z.ZodType<CopiedConcepts & { space: Space }> = z.object({
  space: z.enum(['main', 'draft']).default('main'),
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
  data.setData(FORMAT, JSON.stringify({ space: SPACE, ...concepts }));
}

/** Null when something else was copied. Both workspaces have concepts of their own, so those of the other one cannot be placed here. */
export function readCopied(data: DataTransfer): CopiedConcepts | 'elsewhere' | null {
  try {
    const { space, ...concepts } = copied.parse(JSON.parse(data.getData(FORMAT)));
    return space === SPACE ? concepts : 'elsewhere';
  } catch {
    return null;
  }
}

export const tellAboutElsewhere = (): void =>
  toast({
    id: 'pasted',
    title: `These concepts are in ${SPACE === 'draft' ? 'the main workspace' : 'Draft'}`,
    description: 'Both workspaces are separate, so they cannot be placed on this board.',
  });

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
