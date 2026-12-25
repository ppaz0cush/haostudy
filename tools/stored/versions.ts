import { gunzipSync } from 'node:zlib';

/** The record of an earlier version as JSON. The server compresses it, unless it is very long. */
export const textOfVersion = (record: Uint8Array | string): string =>
  typeof record === 'string' ? record : gunzipSync(record).toString();
