import { CircleArrowUp } from 'lucide-react';
import { isPageOutdated, reloadPage, useComputer } from '@/data';
import { SidebarNote } from './SidebarNote';

/** Only appears when there is something new that the user can see, and has not gone back from. */
export function UpdateNotice({ iconOnly = false }: { iconOnly?: boolean }) {
  const isOutdated = useComputer(isPageOutdated);
  const text = useComputer(({ status }) => {
    const { newest, isChanging, problem } = status?.version ?? {};
    if (isChanging) return 'Changing the version…';
    if (newest && problem) return problem.title;
    return newest && !newest.isDeclined && newest.news.length > 0 ? 'New version' : null;
  });
  const props = { icon: CircleArrowUp, iconOnly };
  if (isOutdated) {
    const reload = () => void reloadPage();
    return <SidebarNote {...props} text="Reload for the new version" target={reload} />;
  }
  return text && <SidebarNote {...props} text={text} target="updates" />;
}
