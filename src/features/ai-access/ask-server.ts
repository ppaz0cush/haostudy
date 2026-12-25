import { connection, persistence } from '@/data';

const NOT_SAVED =
  'The latest changes of the user could not be saved yet, so they are missing here. list_records, and get_record with raw, contain them.';

/**
 * The API for programs answers questions about the data, so that an assistant learns the same in both ways. The server
 * only knows what is saved, so what the user has typed a moment ago is saved first.
 */
export async function askServer<T extends object>(
  path: string,
  query: Record<string, unknown> = {},
): Promise<T> {
  const given = Object.entries(query).filter(([, value]) => value !== undefined);
  const search = new URLSearchParams(given.map(([name, value]) => [name, String(value)]));
  const isSaved = await persistence.flush();
  try {
    const answer = await connection.get<T>(`${path}?${search.toString()}`);
    return isSaved ? answer : { ...answer, notSaved: NOT_SAVED };
  } catch (error) {
    if (isSaved || !(error instanceof Error)) throw error;
    throw new Error(`${error.message}. ${NOT_SAVED}`, { cause: error });
  }
}
