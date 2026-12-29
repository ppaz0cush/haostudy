import { Link } from 'react-router';
import type { Id } from '@/domain';
import { PeekLink, routes, setPeekList } from '@/navigation';
import { DetailSection } from '@/shared/ui/DetailPage';
import { LoadProblem } from '@/shared/ui/feedback';
import { ItemIcon } from './ItemIcon';
import { useMentions, type Mentions } from './use-mentions';

/** What mentions a concept or question. It is only there when something does. */
export function MentionedIn({ id }: { id: Id }) {
  const found = useMentions(id);
  if (found.mentions ? found.mentions.length === 0 : !found.problem) return null;
  return (
    <DetailSection title="Mentioned in">
      <MentionList {...found} />
    </DetailSection>
  );
}

/** Names a question and never quotes it, because its text is the answer. */
export function MentionList({ of, mentions, problem, reload }: Mentions) {
  if (!mentions) return problem ? <LoadProblem reason={problem} onRetry={reload} /> : null;
  return (
    <ul>
      {mentions.map(({ type, id, title, blockId }) => (
        <li
          key={id}
          className="-mx-1.5 flex min-h-7 items-start gap-2 rounded-md px-1.5 py-1 hover:bg-hover"
        >
          <ItemIcon type={type} className="mt-1" />
          {type === 'board' ? (
            <Link to={routes.board(id, of)} className="min-w-0 flex-1 hover:underline">
              {title}
            </Link>
          ) : (
            <PeekLink
              item={{ type, id, blockId }}
              onClick={() =>
                setPeekList(
                  type,
                  mentions.filter((other) => other.type === type).map((other) => other.id),
                )
              }
              className="min-w-0 flex-1"
            >
              {title}
            </PeekLink>
          )}
        </li>
      ))}
    </ul>
  );
}
