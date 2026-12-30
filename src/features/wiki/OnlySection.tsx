import { ScanText } from 'lucide-react';
import { useMatch } from 'react-router';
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
