import { Plus, Workflow, X } from 'lucide-react';
import { Link } from 'react-router';
import { useEntities } from '@/data';
import type { Question } from '@/domain';
import { StatusBadge } from '@/features/knowledge';
import { PeekLink, routes, setPeekList } from '@/navigation';
import { Button, IconButton } from '@/shared/ui/Button';
import { questionActions } from './question-actions';

/** The concepts a question is about, for looking up what was missing in the answer. */
export function RelatedKnowledge({ question }: { question: Question }) {
  const concepts = useEntities((state) => state.concepts);
  const related = question.conceptIds.flatMap((id) => concepts.get(id) ?? []);
  return (
    <div>
      {related.length > 0 && (
        <ul className="mb-1">
          {related.map((concept) => (
            <li
              key={concept.id}
              className="group -mx-1.5 flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-hover"
            >
              <div className="min-w-0 flex-1">
                <PeekLink
                  item={{ type: 'concept', id: concept.id }}
                  onClick={() => setPeekList('concept', question.conceptIds)}
                  className="font-medium whitespace-pre-line"
                >
                  {concept.title}
                </PeekLink>
                {concept.description && (
                  <p className="line-clamp-5 text-xs whitespace-pre-line text-fg-muted">
                    {concept.description}
                  </p>
                )}
              </div>
              <StatusBadge status={concept.status} />
              <IconButton
                icon={X}
                size="sm"
                label={`Unlink ${concept.title}`}
                onClick={() =>
                  questionActions.update(
                    [question.id],
                    { conceptIds: question.conceptIds.filter((id) => id !== concept.id) },
                    'Unlink knowledge',
                  )
                }
                className="-mt-0.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
              />
            </li>
          ))}
        </ul>
      )}
      <div className="-ml-1.5 flex items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          icon={Plus}
          onClick={(event) => questionActions.chooseConcepts(event.currentTarget, [question.id])}
        >
          {related.length > 0 ? 'Edit related knowledge' : 'Link knowledge'}
        </Button>
        {related.length > 0 && (
          <Link
            to={routes.explore(question.id)}
            title="See this question with its concepts and how they are connected"
            className="flex h-6 items-center gap-1 rounded-md px-2 text-xs font-medium text-fg-muted hover:bg-hover hover:text-fg"
          >
            <Workflow size={13} aria-hidden />
            Open graph
          </Link>
        )}
      </div>
    </div>
  );
}
