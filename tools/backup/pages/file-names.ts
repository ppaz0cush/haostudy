/** Leaves room for a folder with a long name, because Windows only allows 260 characters for all of it. */
const MAX_LENGTH = 80;
/** Most systems allow 255 bytes. Letters of other languages take up to four. */
const MAX_BYTES = 200;

const NOT_ALLOWED =
  // oxlint-disable-next-line no-control-regex
  /[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/g;
/** Windows takes these for devices, whatever comes after a dot. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i;

/** A title as the name of a file that every system accepts. */
function nameFor(title: string): string {
  const clean = title.normalize('NFC').replaceAll(NOT_ALLOWED, ' ').replaceAll(/\s+/g, ' ').trim();
  let characters = Array.from(clean.replace(/^[. ]+/, '')).slice(0, MAX_LENGTH);
  while (Buffer.byteLength(characters.join('')) > MAX_BYTES) characters = characters.slice(0, -1);
  return (
    characters
      .join('')
      .replace(/[. ]+$/, '')
      .trim()
      .replace(RESERVED, '$1_') || 'Untitled'
  );
}

/** Gives every title a name of its own. Windows does not distinguish “Heap” and “heap”. */
export function createNames(): (title: string) => string {
  const taken = new Set<string>();
  return (title) => {
    const name = nameFor(title);
    for (let number = 1; ; number++) {
      const candidate = number === 1 ? name : `${name} (${number})`;
      if (taken.has(candidate.toLowerCase())) continue;
      taken.add(candidate.toLowerCase());
      return candidate;
    }
  };
}
