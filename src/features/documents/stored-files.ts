import { resolveAttachmentUrl } from '@/data';
import { attachmentIdFromUrl, type DocBlock } from '@/domain';
import { reasonOf } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';
import { fileName } from './file-name';

/**
 * A stored file must be saved and never opened. Opened, it would belong to the app, and a script in
 * it could read all of the app's data. Images from websites may contain one, too (SVG).
 */
export const isStoredFile = ({ props }: DocBlock): boolean =>
  attachmentIdFromUrl(String(props.url ?? '')) !== null;

export async function saveStoredFile(file: DocBlock): Promise<void> {
  const link = document.createElement('a');
  link.download = fileName(file);
  try {
    link.href = await resolveAttachmentUrl(String(file.props.url));
  } catch (error) {
    toast({ title: `${link.download} is not available`, description: reasonOf(error) });
    return;
  }
  link.click();
}
