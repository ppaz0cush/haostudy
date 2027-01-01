import { isSharedKind, type Id } from '@/domain';
import { OTHER_SPACE } from '@/shared/config/space';
import { getGateway } from './persistence';

/** How many lines in the other workspace have this kind, because it changes there as well. Null when the server cannot be asked. */
export const countLinesElsewhere = async (kindId: Id): Promise<number | null> => {
  if (!isSharedKind(kindId)) return 0;
  const counts = await getGateway()
    .countLines(kindId)
    .catch(() => null);
  return counts && counts[OTHER_SPACE];
};
