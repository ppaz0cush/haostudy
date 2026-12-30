import { Pencil, ScanText } from 'lucide-react';
import { useMatch } from 'react-router';
import { sectionBlocks, type DocBlock, type Id } from '@/domain';
import { DocumentReader } from '@/features/documents';
import { IS_WIKI } from '@/shared/config/space';
import { SHORTCUTS } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import { useReader } from './wiki-view';

/** Whether an article is open and nothing should be around it. */
export function useIsAlone(): boolean {
  const isOn = useReader((state) => state.onlySection);
  const article = useMatch('/articles/:articleId');
  return IS_WIKI && isOn && article !== null;
}

/** The way back. The one that turns it on is in the header of the article. */
export function ShowAllButton({ onLeave }: { onLeave: () => void }) {
  return (
    <IconButton
      icon={ScanText}
      label="Show everything again"
      shortcut={SHORTCUTS.onlySection.keys}
      className="bg-accent-soft text-accent"
      onClick={onLeave}
    />
  );
}

/** For reading only: in an editor, keys could reach the parts that are hidden. */
export function SectionReader({
  blocks,
  sectionId,
}: {
  blocks: readonly DocBlock[];
  sectionId: Id | undefined;
}) {
  const shown = sectionId ? sectionBlocks(blocks, sectionId) : blocks;
  return shown.length > 0 ? (
    <DocumentReader blocks={shown} />
  ) : (
    <p className="text-fg-faint">Nothing is written here yet.</p>
  );
}

export function EditSectionButton({ onEdit }: { onEdit: () => void }) {
  return <IconButton icon={Pencil} label="Edit in the whole text" onClick={onEdit} />;
}
