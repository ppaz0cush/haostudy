import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createRandom } from './random';

/**
 * Makes everything the same each time that nobody can predict otherwise: random numbers, ids, and what other threads
 * calculate. Those finish in any order, so their work is done in this one.
 */
export function makeRepeatable(seed: number): void {
  const { next, below } = createRandom(`ids ${seed}`);
  Math.random = next;
  const digit = (letter: string) => (letter === 'x' ? below(16) : 8 + below(4)).toString(16);
  define('crypto', {
    subtle: {
      digest: async (_: 'SHA-256', content: ArrayBuffer | Uint8Array) =>
        new Uint8Array(createHash('sha256').update(new Uint8Array(content)).digest()).buffer,
    },
    getRandomValues: (bytes: Uint8Array) => bytes.map(() => below(256)),
    randomUUID: () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replaceAll(/[xy]/g, digit),
  });
  define('CompressionStream', streamThrough(gzipSync));
  define('DecompressionStream', streamThrough(gunzipSync));
}

const define = (name: string, value: object) =>
  Object.defineProperty(globalThis, name, { configurable: true, value });

const streamThrough = (convert: (content: Buffer) => Uint8Array) =>
  class extends TransformStream<Uint8Array, Uint8Array> {
    constructor() {
      const parts: Uint8Array[] = [];
      super({
        transform: (part) => void parts.push(part),
        flush: (controller) => controller.enqueue(new Uint8Array(convert(Buffer.concat(parts)))),
      });
    }
  };
