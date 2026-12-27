import { z } from 'zod';
import {
  COLLECTION_SCHEMAS,
  type RecordChange,
  type RefusedRecord,
  type TableName,
  type WireRecord,
} from '@/contract';
import { ApiError } from '../http/errors';
import { maxByteLength, MAX_PARAMETER_BYTES } from './write';

const id = z.string().min(1);
const date = z.iso.datetime();
const timestamps = { createdAt: date, updatedAt: date };
/** That it is JSON is checked by the database, which is faster. */
const json = z.string().min(2);

/** What a record has to look like when it arrives. */
const SCHEMAS: Record<TableName, z.ZodType> = {
  ...COLLECTION_SCHEMAS,
  documents: z.object({
    id,
    format: z.literal('blocks'),
    formatVersion: z.literal(1),
    blocks: json,
    plainText: z.string(),
    ...timestamps,
  }),
  drawings: z.object({
    id,
    content: json,
    preview: z
      .object({
        attachmentId: id,
        width: z.number(),
        height: z.number(),
        contentKey: z.string(),
      })
      .nullable(),
    conflicts: json,
    plainText: z.string(),
    ...timestamps,
  }),
  attachments: z.object({
    id,
    name: z.string(),
    mimeType: z.string().min(1),
    size: z.int().min(0),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    createdAt: date,
  }),
};

/** Why a record cannot be stored; null when it can. */
function findProblem({ table, id: recordId, value }: RecordChange): string | null {
  if (value === null) return null;
  const result = SCHEMAS[table].safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    return `${issue?.path.join('.') || 'record'}: ${issue?.message ?? 'not valid'}`;
  }
  if (value.id !== recordId) return 'id: not the id of the change';
  return hasEnd(value) ? 'A text contains the character U+0000' : null;
}

export const isStorable = ({ table, id: recordId }: RecordChange, value: WireRecord): boolean =>
  findProblem({ table, id: recordId, value }) === null && !isTooLarge({ value });

/** Tools for databases take this character for the end of a text, so a backup would lack the rest. */
const hasEnd = (value: unknown): boolean =>
  typeof value === 'string'
    ? value.includes('\0')
    : typeof value === 'object' && value !== null && Object.values(value).some(hasEnd);

/** The database makes JSON of a whole record when it is read, which has to fit as well. */
const isTooLarge = ({ value }: Pick<RecordChange, 'value'>): boolean =>
  // A character never needs more than six bytes there. Making JSON only to measure it takes time.
  lengthOf(value) * 6 > MAX_PARAMETER_BYTES &&
  maxByteLength(JSON.stringify(value)) > MAX_PARAMETER_BYTES;

/** About as long as the JSON of a value, and never less. */
const lengthOf = (value: unknown): number =>
  typeof value === 'object' && value !== null
    ? Object.entries(value).reduce((sum, [name, it]) => sum + name.length + 4 + lengthOf(it), 2)
    : typeof value === 'string'
      ? value.length + 2
      : 25;

/**
 * Fails with a list of the records that are not valid. The client can then store the others. Measuring records takes
 * time, and is only necessary when the whole request, with its `size` in bytes, is larger than a record may be.
 */
export function requireValid(changes: readonly RecordChange[], size: number): void {
  const refused: RefusedRecord[] = changes.flatMap((change) => {
    const reason =
      findProblem(change) ??
      (size > MAX_PARAMETER_BYTES && isTooLarge(change)
        ? 'It is larger than 1.9 MB, which is the most that the database can store'
        : null);
    return reason ? [{ table: change.table, id: change.id, reason }] : [];
  });
  if (refused.length === 0) return;
  const [first] = refused;
  throw new ApiError(
    'refused',
    `${refused.length === 1 ? 'A record is' : `${refused.length} records are`} not valid, for example ${first!.table} ${first!.id}: ${first!.reason}`,
    { refused },
  );
}
