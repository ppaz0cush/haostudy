import { GraduationCap } from 'lucide-react';
import { Link } from 'react-router';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { plural } from '@/shared/lib/format';
import { EmptyState } from '@/shared/ui/feedback';
import { usePractice } from './running-practice';

/** `/practice`, only in Tech. Package D builds it. */
export function PracticePage() {
  const running = usePractice((state) => state.running);
  useDocumentTitle('Practice');
  return (
    <EmptyState
      icon={GraduationCap}
      title={running ? `Practicing ${running.title}` : 'Nothing is being practiced'}
      description={
        running
          ? `${plural(running.conceptIds.length, 'concept')}, one at a time. They come here.`
          : 'Every table view has a button that begins it.'
      }
      action={
        <Link to={routes.start} className="text-accent hover:underline">
          Show everything
        </Link>
      }
      className="flex-1"
    />
  );
}
