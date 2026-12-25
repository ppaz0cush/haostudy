import { isSame, readHistory, useEntities, type EarlierRecord, type TextOwner } from '@/data';
import type { Concept, Question } from '@/domain';
import { formatDateTime } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { putBack } from './detail-actions';
import { findChanges, type FieldChange } from './field-history';
import { describeValue, fieldLabel, type FieldName } from './fields';
import { usePages } from './use-pages';
import { LoadProblem } from './VersionBrowser';

/** Writing a text also touches its concept, so many earlier states in a row can have nothing to show. */
const MAX_PAGES_AT_ONCE = 5;

const VERBS = { update: 'Changed', delete: 'Deleted', lost: 'Overruled' } as const;

interface DetailHistoryProps {
  owner: TextOwner;
  record: Concept | Question;
}

/** What the fields of a concept or question contained before, also when another computer has overruled it. */
export function DetailHistory({ owner, record }: DetailHistoryProps) {
  const { collection, id } = owner;
  const { pages, problem, isLoading, hasMore, showMore, reload } = usePages(
    record,
    async (before: readonly Page[]) => {
      const known = before.flatMap(({ states }) => states);
      const shown = findChanges(known, record).length;
      let page: Page = { states: [], next: before.at(-1)?.next ?? null };
      for (let count = 0; count < MAX_PAGES_AT_ONCE; count += 1) {
        const { states, next } = await readHistory(collection, id, page.next ?? undefined);
        page = { states: [...page.states, ...states], next };
        if (next === null || findChanges([...known, ...page.states], record).length > shown) break;
      }
      return page;
    },
  );
  const changes = findChanges(
    pages.flatMap(({ states }) => states),
    record,
  );

  if (problem && pages.length === 0) return <LoadProblem reason={problem} onRetry={reload} />;
  if (pages.length === 0) return <Loading />;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
      {changes.length === 0 && !hasMore ? (
        <EmptyState
          title="Nothing was changed yet"
          description="When you change the title, a description or another field, its earlier value is kept here."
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
                present={record}
                onPutBack={(field) => putBack(owner, field, change.before)}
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
  states: EarlierRecord<TextOwner['collection']>[];
  next: number | null;
}

interface ChangeProps {
  change: FieldChange;
  present: Concept | Question;
  onPutBack: (field: FieldName) => void;
}

function Change({ change: { kind, at, actor, fields, before }, present, onPutBack }: ChangeProps) {
  const names = useEntities();
  return (
    <li className="mt-4 border-t border-line pt-3">
      <p>
        <span className="font-medium">
          {VERBS[kind]} <time dateTime={at}>{formatDateTime(at)}</time>
        </span>{' '}
        <span className="text-fg-muted">
          {kind === 'lost'
            ? `· an edit by ${actor} that a later one has replaced. It contained:`
            : `by ${actor}. Before, it was:`}
        </span>
      </p>
      <dl>
        {fields.map((field) => (
          <div key={field} className="mt-2 flex items-start gap-3">
            <dt className="w-32 shrink-0 py-0.5 text-fg-muted">{fieldLabel(field)}</dt>
            <dd className="min-w-0 flex-1 py-0.5 break-words whitespace-pre-wrap">
              {describeValue(field, before, names) || <span className="text-fg-faint">Empty</span>}
            </dd>
            {isSame(before[field], (present as typeof before)[field]) ? (
              <span className="shrink-0 py-0.5 text-xs text-fg-faint">As it is now</span>
            ) : (
              <Button
                size="sm"
                aria-label={`Restore this value of ${fieldLabel(field)}`}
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
