import { Link } from 'react-router';
import { routes } from '@/navigation';
import { useOpenHistory } from './history-session';

/** Who has written something. An AI leads to everything that AIs have done to it, where that can be taken back. */
export function Writer({ name }: { name: string }) {
  const record = useOpenHistory(({ conceptId }) => conceptId);
  if (!record || !/^(AI|key): /.test(name)) return name;
  return (
    <Link to={routes.aiActivity({ record })} className="text-accent hover:underline">
      {name}
    </Link>
  );
}
