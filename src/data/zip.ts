/**
 * Just enough of the ZIP format for backups. Any program can open them, also in ten years and
 * without this app, and nothing in here ever becomes one long text, whose length is limited.
 */
export interface ZipEntry {
  path: string;
  content: Blob;
  /** Worth it for text. Images are compressed already. */
  compress?: boolean;
}

const LOCAL_HEADER = 0x04034b50;
const DIRECTORY_HEADER = 0x02014b50;
const END_OF_DIRECTORY = 0x06054b50;
const END_LENGTH = 22;
const MAX_COMMENT = 0xffff;
const VERSION = 20;
const UTF8_NAMES = 0x0800;
const STORED = 0;
const DEFLATED = 8;
/** Beyond these, the format needs extensions that are not written here. */
const MAX_SIZE = 0xffffffff;
const MAX_ENTRIES = 0xffff;

/** A file that cannot be read is skipped, so that it does not take everything else with it. */
export async function createZip(
  entries: readonly ZipEntry[],
  at = new Date(),
): Promise<{ file: Blob; skipped: string[] }> {
  const files: BlobPart[] = [];
  const skipped: string[] = [];
  const directory: BlobPart[] = [];
  let filesSize = 0;
  let directorySize = 0;
  let count = 0;
  for (const { path, content, compress } of entries) {
    const sum = await checksum(content).catch(() => null);
    if (sum === null) {
      skipped.push(path);
      continue;
    }
    count++;
    const name = new TextEncoder().encode(path);
    const packed = compress ? await pipe(content, new CompressionStream('deflate-raw')) : content;
    const header: Field[] = [
      [2, VERSION],
      [2, UTF8_NAMES],
      [2, compress ? DEFLATED : STORED],
      ...dosTime(at),
      [4, sum],
      [4, packed.size],
      [4, content.size],
      [2, name.length],
      [2, 0],
    ];
    files.push(pack([[4, LOCAL_HEADER], ...header]), name, packed);
    // No comment, first disk, no attributes, and where the file starts.
    const position: Field[] = [
      [2, 0],
      [2, 0],
      [2, 0],
      [4, 0],
      [4, filesSize],
    ];
    directory.push(pack([[4, DIRECTORY_HEADER], [2, VERSION], ...header, ...position]), name);
    filesSize += 30 + name.length + packed.size;
    directorySize += 46 + name.length;
  }
  if (filesSize + directorySize > MAX_SIZE || count > MAX_ENTRIES) {
    throw new Error('There is more than fits into one file (4 GB or 65,535 images)');
  }
  const end = pack([
    [4, END_OF_DIRECTORY],
    [2, 0],
    [2, 0],
    [2, count],
    [2, count],
    [4, directorySize],
    [4, filesSize],
    [2, 0],
  ]);
  return { file: new Blob([...files, ...directory, end], { type: 'application/zip' }), skipped };
}

/** Whether a file starts like an archive, complete or not. */
export const isZip = async (file: Blob): Promise<boolean> =>
  file.size >= 4 && (await viewOf(file.slice(0, 4))).getUint32(0, true) === LOCAL_HEADER;

/** The files of an archive by path. Reading one fails when its content is not what was put in. */
export async function openZip(file: Blob): Promise<ReadonlyMap<string, () => Promise<Blob>>> {
  const files = new Map<string, () => Promise<Blob>>();
  const incomplete = () => new Error('The file is damaged or incomplete');
  const tail = await viewOf(file.slice(-END_LENGTH - MAX_COMMENT));
  let end = tail.byteLength - END_LENGTH;
  while (end >= 0 && tail.getUint32(end, true) !== END_OF_DIRECTORY) end--;
  if (end < 0) throw incomplete();
  const count = tail.getUint16(end + 10, true);
  const start = tail.getUint32(end + 16, true);
  const directory = await viewOf(file.slice(start, start + tail.getUint32(end + 12, true)));
  let at = 0;
  for (let index = 0; index < count; index++) {
    if (at + 46 > directory.byteLength || directory.getUint32(at, true) !== DIRECTORY_HEADER) {
      throw incomplete();
    }
    const [method, nameLength, extraLength, commentLength] = [10, 28, 30, 32].map((offset) =>
      directory.getUint16(at + offset, true),
    ) as [number, number, number, number];
    const [expected, packedSize, size, position] = [16, 20, 24, 42].map((offset) =>
      directory.getUint32(at + offset, true),
    ) as [number, number, number, number];
    const name = new TextDecoder().decode(directory.buffer.slice(at + 46, at + 46 + nameLength));
    // Windows PowerShell separates folders its own way.
    const path = name.replaceAll('\\', '/');
    files.set(path, async () => {
      const header = await viewOf(file.slice(position, position + 30));
      const from = position + 30 + header.getUint16(26, true) + header.getUint16(28, true);
      const packed = file.slice(from, from + packedSize);
      const content = await (
        method === DEFLATED
          ? pipe(packed, new DecompressionStream('deflate-raw'))
          : Promise.resolve(packed)
      ).catch(() => null);
      if (content?.size !== size || (await checksum(content)) !== expected) {
        throw new Error(`“${path}” is damaged`);
      }
      return content;
    });
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

type Field = [bytes: 2 | 4, value: number];

/** All numbers of the format are written with the lowest byte first. */
function pack(fields: readonly Field[]): Uint8Array<ArrayBuffer> {
  const view = new DataView(new ArrayBuffer(fields.reduce((sum, [bytes]) => sum + bytes, 0)));
  let offset = 0;
  for (const [bytes, value] of fields) {
    if (bytes === 2) view.setUint16(offset, value, true);
    else view.setUint32(offset, value, true);
    offset += bytes;
  }
  return new Uint8Array(view.buffer);
}

const viewOf = async (part: Blob): Promise<DataView> => new DataView(await part.arrayBuffer());

const pipe = (content: Blob, through: CompressionStream | DecompressionStream): Promise<Blob> =>
  new Response(content.stream().pipeThrough(through)).blob();

const dosTime = (at: Date): Field[] => [
  [2, (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1)],
  [2, ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate()],
];

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

/** The CRC-32 that the format prescribes. */
async function checksum(content: Blob): Promise<number> {
  const bytes = new Uint8Array(await content.arrayBuffer());
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index++) {
    crc = CRC_TABLE[(crc ^ bytes[index]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
