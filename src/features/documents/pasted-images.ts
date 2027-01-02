import { addAttachment } from '@/data';
import { attachmentIdFromUrl, type Id } from '@/domain';
import { plural } from '@/shared/lib/format';
import { finishBeforeLeaving } from '@/shared/lib/unfinished';
import { toast } from '@/shared/ui/toast';
import { continueBelow } from './cursor';
import type { DocumentEditor } from './editor-schema';

/** Some addresses never answer. The user should hear about the images while still at it. */
const DOWNLOAD_TIMEOUT = 20_000;

/**
 * An image copied or dragged from a website comes as a file and as formatted text with its address.
 * The editor would prefer the text, and the image would disappear together with the website.
 * Returns false when there is anything else to insert: a spreadsheet offers a picture of its table.
 */
export function insertImageFile(
  event: ClipboardEvent | DragEvent,
  editor: DocumentEditor,
): boolean {
  const isPaste = event instanceof ClipboardEvent;
  const image = findSingleImage(isPaste ? event.clipboardData : event.dataTransfer);
  if (!image) return false;
  const fileOnly = new DataTransfer();
  fileOnly.items.add(image);
  const options = { bubbles: true, cancelable: true };
  const { clientX, clientY } = event as DragEvent;
  // The editor stores a file when it comes alone.
  editor.domElement?.dispatchEvent(
    isPaste
      ? new ClipboardEvent('paste', { ...options, clipboardData: fileOnly })
      : new DragEvent('drop', { ...options, dataTransfer: fileOnly, clientX, clientY }),
  );
  return true;
}

function findSingleImage(data: DataTransfer | null): File | null {
  // Blocks of a document bring everything they need, also when they are only moved.
  if (!data || data.types.includes('blocknote/html')) return null;
  const image = [...data.files].find((file) => file.type.startsWith('image/'));
  const html = data.getData('text/html');
  if (!image || !html) return null;
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  const isSingle = body.querySelectorAll('img').length === 1;
  return isSingle && !body.querySelector('table') && !body.textContent.trim() ? image : null;
}

/**
 * Runs `insert` and stores the images that it added as links, which is all that formatted text
 * contains. Many websites do not let others read their images, so the user has to know which ones
 * may get lost. `onStored` is called at the end, when the editor may not be shown any more.
 */
export async function storeInsertedImages(
  editor: DocumentEditor,
  insert: () => unknown,
  onStored: () => void,
): Promise<void> {
  const before = findLinkedImages(editor);
  await insert();
  const added = [...findLinkedImages(editor)].filter(([id]) => !before.has(id));
  const { block } = editor.getTextCursorPosition();
  if (added.some(([id]) => id === block.id)) continueBelow(editor, block.id);
  await storeImages(editor, added, onStored);
}

/** An image that is only a link so far: the block and the address. */
type LinkedImage = [id: Id, address: string];

async function storeImages(
  editor: DocumentEditor,
  images: LinkedImage[],
  onStored: () => void,
): Promise<void> {
  const results = await Promise.all(images.map((image) => storeImage(editor, image)));
  if (results.includes('stored')) onStored();
  storeWhenBack(
    editor,
    images.filter((_, index) => results[index] === 'gone'),
    onStored,
  );
  const count = results.filter((result) => result === 'linked').length;
  if (count === 0) return;
  toast({
    title: `${plural(count, 'image')} ${count === 1 ? 'is' : 'are'} only linked`,
    description:
      count === 1
        ? 'It disappears when the website removes it. To keep it, copy the image itself and paste it here.'
        : 'They disappear when the website removes them. To keep one, copy the image itself and paste it here.',
  });
}

/** The user may have undone the insertion before the images had arrived. Redo brings back links. */
function storeWhenBack(editor: DocumentEditor, images: LinkedImage[], onStored: () => void): void {
  if (images.length === 0) return;
  const storeIfBack = () => {
    if (!images.some((image) => isLinked(editor, image))) return;
    stop();
    finishBeforeLeaving(storeImages(editor, images, onStored));
  };
  const stop = editor.onChange(storeIfBack);
  // Other images of the same insertion may have taken so long that they are back already.
  storeIfBack();
}

function isLinked(editor: DocumentEditor, [id, address]: LinkedImage): boolean {
  const block = editor.getBlock(id);
  return block?.type === 'image' && block.props.url === address;
}

function findLinkedImages(editor: DocumentEditor): Map<Id, string> {
  const images = new Map<Id, string>();
  editor.forEachBlock((block) => {
    if (block.type === 'image' && block.props.url && !attachmentIdFromUrl(block.props.url)) {
      images.set(block.id, block.props.url);
    }
    return true;
  });
  return images;
}

async function storeImage(
  editor: DocumentEditor,
  linked: LinkedImage,
): Promise<'stored' | 'linked' | 'gone'> {
  const image = await download(linked[1]);
  if (!isLinked(editor, linked)) return 'gone';
  if (!image) return 'linked';
  const url = addAttachment(new File([image], 'image', { type: image.type }));
  editor.transact((tr) => {
    // What the user did was to insert an image, and undo takes back exactly that.
    tr.setMeta('addToHistory', false);
    editor.updateBlock(linked[0], { type: 'image', props: { url } });
  });
  return 'stored';
}

async function download(address: string): Promise<Blob | null> {
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT) });
    const content = await response.blob();
    return response.ok && content.type.startsWith('image/') ? content : null;
  } catch {
    return null;
  }
}
