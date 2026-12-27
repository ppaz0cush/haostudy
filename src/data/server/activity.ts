import type { AiJobChanges, AiJobPage, UndoProgress } from '@/contract';
import type { Id } from '@/domain';
import type { ActivityGateway } from '../gateway/activity';
import { RequestError, type Connection } from './connection';

/** As much as fits on a screen or two. */
const JOBS_PER_PAGE = 20;
const CHANGES_PER_PAGE = 50;

const pathOf = (id: Id): string => `/ai-activity/${encodeURIComponent(id)}`;

/** The part of the gateway that is about what AIs have done. */
export function createActivityGateway(connection: Connection): ActivityGateway {
  return {
    readJobs({ actor, record }, offset) {
      const query = new URLSearchParams({ limit: String(JOBS_PER_PAGE), offset: String(offset) });
      if (actor) query.set('actor', actor);
      if (record) query.set('record', record);
      return connection.get<AiJobPage>(`/ai-activity?${query}`);
    },
    readJob: (id, offset) =>
      orNull(
        connection.get<AiJobChanges>(`${pathOf(id)}?limit=${CHANGES_PER_PAGE}&offset=${offset}`),
      ),
    takeBack: (id, direction) =>
      orNull(connection.send<UndoProgress>('POST', `${pathOf(id)}/${direction}`)),
  };
}

async function orNull<T>(answer: Promise<T>): Promise<T | null> {
  try {
    return await answer;
  } catch (error) {
    if (error instanceof RequestError && error.code === 'not_found') return null;
    throw error;
  }
}
