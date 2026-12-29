import { findMentions, useEntities, useMentionsVersion } from '@/data';
import type { Id, LinkedItem } from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';

/** A concept or question whose text links to the one that is shown, or a board with a shape that does. */
export interface MentioningItem {
  type: LinkedItem['type'] | 'board';
  id: Id;
  title: string;
  /** The first place in its text with the link. */
  blockId: Id | undefined;
}

export interface Mentions {
  /** What is mentioned. */
  of: Id;
  /** Undefined until the server has answered. */
  mentions: MentioningItem[] | undefined;
  problem?: string;
  reload: () => void;
}

/**
 * What mentions a concept or question: problems first, then concepts and boards. The names come from
 * memory, so what was renamed or deleted a moment ago is right without asking again.
 */
export function useMentions(id: Id): Mentions {
  const version = useMentionsVersion();
  const loaded = useLoaded(`${id} ${version}`, async () => ({ id, found: await findMentions(id) }));
  const concepts = useEntities((state) => state.concepts);
  const questions = useEntities((state) => state.questions);
  const boards = useEntities((state) => state.boards);

  const found = loaded.value?.id === id ? loaded.value.found : undefined;
  const mentions = found
    ?.flatMap(({ type, id: from, blockIds }): MentioningItem[] => {
      if (type === 'board') {
        const board = boards.get(from);
        return board ? [{ type, id: from, title: board.name, blockId: undefined }] : [];
      }
      const item = (type === 'concept' ? concepts : questions).get(from);
      return item && item.archivedAt === null
        ? [{ type, id: from, title: item.title, blockId: blockIds[0] }]
        : [];
    })
    .toSorted((a, b) => b.type.localeCompare(a.type) || a.title.localeCompare(b.title));
  return { of: id, mentions, problem: loaded.problem, reload: loaded.reload };
}
