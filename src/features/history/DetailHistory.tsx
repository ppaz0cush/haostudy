import { readHistory, useEntities, type EarlierRecord } from '@/data';
import { isSame, spreadValues, type Concept } from '@/domain';
import { usePages } from '@/shared/hooks/use-pages';
import { formatDateTime } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading, LoadProblem } from '@/shared/ui/feedback';
import { putBack } from './detail-actions';
import { findChanges, type FieldChange } from './field-history';
import { describeValue, labelOf, type Details, type FieldName } from './fields';
import { Writer } from './Writer';

/** Writing a text also touches its concept, so many earlier states in a row can have nothing to show. */
const MAX_PAGES_AT_ONCE = 5;

const VERBS = { update: 'Changed', delete: 'Deleted', lost: 'Overruled' } as const;

/** What the fields of a concept contained before, also when another computer has overruled it. */
export function DetailHistory({ concept }: { concept: Concept }) {
  const { id } = concept;
  const { pages, problem, isLoading, hasMore, showMore, reload } = usePages(
    concept,
    async (before: readonly Page[]) => {
      const known = before.flatMap(({ states }) => states);
      const shown = findChanges(known, concept).length;
      let page: Page = { states: [], next: before.at(-1)?.next ?? null };
      for (let count = 0; count < MAX_PAGES_AT_ONCE; count += 1) {
        const { states, next } = await readHistory('concepts', id, page.next ?? undefined);
        page = { states: [...page.states, ...states], next };
        if (next === null || findChanges([...known, ...page.states], concept).length > shown) break;
      }
      return page;
    },
  );
  const changes = findChanges(
    pages.flatMap(({ states }) => states),
    concept,
  );

  if (problem && pages.length === 0) return <LoadProblem reason={problem} onRetry={reload} />;
  if (pages.length === 0) return <Loading />;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
      {changes.length === 0 && !hasMore ? (
        <EmptyState
          title="Nothing was changed yet"
          description="When you change the name or another field, its earlier value is kept here."
        />
      ) : (
        <>
          <p className="text-fg-muted">
            What the fields contained before they were changed, latest first.
          </p>
          <ol aria-label="Changes">
            {changes.map((change) => (
              <Change
                key={`${change.revision} ${change.kind}`}
                change={change}
                present={concept}
                onPutBack={(field) => putBack(id, field, change.before)}
              />
            ))}
          </ol>
        </>
      )}
      {problem && <p className="mt-4 text-danger">Not everything could be loaded. {problem}</p>}
      {hasMore && (
        <Button className="mt-4" disabled={isLoading} onClick={showMore}>
          Show earlier
        </Button>
      )}
    </div>
  );
}

interface Page {
  states: EarlierRecord<'concepts'>[];
  next: number | null;
}

interface ChangeProps {
  change: FieldChange;
  present: Concept;
  onPutBack: (field: FieldName) => void;
}

function Change({ change: { kind, at, actor, fields, before }, present, onPutBack }: ChangeProps) {
  const names = useEntities();
  const now = spreadValues(present) as Details;
  return (
    <li className="mt-4 border-t border-line pt-3">
      <p>
        <span className="font-medium">
          {VERBS[kind]} <time dateTime={at}>{formatDateTime(at)}</time>
        </span>{' '}
        <span className="text-fg-muted">
          {kind === 'lost' ? '· an edit by ' : 'by '}
          <Writer name={actor} />
          {kind === 'lost' ? ' that a later one has replaced. It contained:' : '. Before, it was:'}
        </span>
      </p>
      <dl>
        {fields.map((field) => (
          <div key={field} className="mt-2 flex items-start gap-3">
            <dt className="w-32 shrink-0 py-0.5 text-fg-muted">{labelOf(field, names)}</dt>
            <dd className="min-w-0 flex-1 py-0.5 break-words whitespace-pre-wrap">
              {describeValue(field, before, names) || <span className="text-fg-faint">Empty</span>}
            </dd>
            {isSame(before[field], now[field]) ? (
              <span className="shrink-0 py-0.5 text-xs text-fg-faint">As it is now</span>
            ) : (
              <Button
                size="sm"
                aria-label={`Restore this value of ${labelOf(field, names)}`}
                onClick={() => onPutBack(field)}
              >
                Restore
              </Button>
            )}
          </div>
        ))}
      </dl>
    </li>
  );
}
