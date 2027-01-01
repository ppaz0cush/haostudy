import { useState } from 'react';
import { findOnlyUsedHere, useEntities, type OnlyUsedHere } from '@/data';
import type { Concept, Id, UsePlace } from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { plural, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Checkbox } from '@/shared/ui/controls';
import { Dialog } from '@/shared/ui/Dialog';
import { Loading, LoadProblem } from '@/shared/ui/feedback';
import { nameOf } from '../concept-name';
import {
  closeDeletion,
  describeConcepts,
  remove,
  removeWith,
  useDeletion,
} from './remove-concepts';

type Request = NonNullable<ReturnType<typeof useDeletion.getState>['request']>;

/** Asks what goes along with concepts whose pages have drawings. The shell shows it once, for `removeConcepts` from everywhere. */
export function DeletionHost() {
  const request = useDeletion((state) => state.request);
  return request && <Deletion key={request.conceptIds.join()} request={request} />;
}

function Deletion({ request }: { request: Request }) {
  const { conceptIds } = request;
  const [what] = useState(() => describeConcepts(conceptIds));
  const { value: find, problem, reload } = useLoaded(request, () => findOnlyUsedHere(conceptIds));
  const [decided, setDecided] = useState<ReadonlyMap<Id, boolean>>(new Map());
  const [isDeleting, setIsDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const found = find?.(decided);
  const chosen = new Set((found ?? []).flatMap(({ concept, goes }) => (goes ? [concept.id] : [])));

  const confirm = async () => {
    if (isDeleting) return;
    // Nobody has to know where anything is used when nothing goes along.
    if (!found || chosen.size === 0) {
      closeDeletion();
      remove(request, []);
      return;
    }
    setIsDeleting(true);
    setFailure(null);
    try {
      await removeWith(request, chosen, decided);
    } catch (error) {
      setFailure(reasonOf(error));
    }
    setIsDeleting(false);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && closeDeletion()}
      title={`Delete ${what}`}
      description="What is only used on its page can go along. Everything can be brought back from the trash."
      className="w-[min(38rem,calc(100vw-2rem))]"
      footer={
        <>
          <Button onClick={closeDeletion}>Cancel</Button>
          <Button
            variant="danger"
            disabled={!found && !problem}
            aria-busy={isDeleting}
            onClick={() => void confirm()}
          >
            {chosen.size > 0
              ? `Delete ${plural(conceptIds.length + chosen.size, 'concept')}`
              : `Delete only ${what}`}
          </Button>
        </>
      }
    >
      <div
        inert={isDeleting}
        className="flex min-h-0 flex-col gap-2 overflow-y-auto px-4 pt-1 pb-2"
      >
        {failure && (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-danger">
            Nothing was deleted. {failure}
          </p>
        )}
        {found ? (
          <Choices
            found={found}
            onDecide={(ids, goes) => setDecided(withAll(decided, ids, goes))}
          />
        ) : problem ? (
          <LoadProblem reason={problem} onRetry={reload} />
        ) : (
          <Loading label="Looking where else they are used…" />
        )}
      </div>
    </Dialog>
  );
}

const withAll = (decided: ReadonlyMap<Id, boolean>, ids: readonly Id[], goes: boolean) =>
  new Map([...decided, ...ids.map((id) => [id, goes] as const)]);

interface ChoicesProps {
  found: readonly OnlyUsedHere[];
  onDecide: (ids: readonly Id[], goes: boolean) => void;
}

function Choices({ found, onDecide }: ChoicesProps) {
  const concepts = useEntities((state) => state.concepts);
  const going = found.filter(({ goes }) => goes);
  if (found.length === 0) return <p className="text-fg-muted">There is nothing else on it.</p>;
  return (
    <>
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium text-fg-faint">
          {going.length} of {found.length} go along
        </h3>
        {going.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              onDecide(
                going.map(({ concept }) => concept.id),
                false,
              )
            }
          >
            Keep all
          </Button>
        )}
      </div>
      <ul aria-label="Goes along" className="rounded-md border border-line py-1">
        {asTree(found).map(({ concept, goes, because, hasText, hasDrawing, depth }) => {
          const { id } = concept;
          return (
            <li key={id}>
              <label
                className="flex items-start gap-2 px-3 py-1 select-none hover:bg-hover"
                style={{ paddingLeft: `${0.75 + Math.min(depth, 6) * 1.25}rem` }}
              >
                <Checkbox
                  label={nameOf(concept)}
                  checked={goes}
                  onCheckedChange={(checked) => onDecide([id], checked)}
                  className="mt-0.75"
                />
                <span className="min-w-0 flex-1 wrap-anywhere">
                  {nameOf(concept)}
                  {because.length > 0 && (
                    <span className="block text-fg-muted">{whereElse(because, concepts)}</span>
                  )}
                </span>
                <span className="shrink-0 text-fg-muted">
                  {[hasText && 'has text', hasDrawing && 'has a drawing']
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** What is on the page of another one comes right below it. */
function asTree(found: readonly OnlyUsedHere[]): (OnlyUsedHere & { depth: number })[] {
  const ids = new Set(found.map(({ concept }) => concept.id));
  const below = Map.groupBy(found, ({ pageOf }) => (ids.has(pageOf) ? pageOf : null));
  const list = (page: Id | null, depth: number): (OnlyUsedHere & { depth: number })[] =>
    (below.get(page) ?? []).flatMap((item) => [
      { ...item, depth },
      ...list(item.concept.id, depth + 1),
    ]);
  return list(null, 0);
}

const WORDS: Readonly<Record<UsePlace['kind'], string>> = {
  drawing: 'in a drawing of',
  link: 'linked on',
  line: 'has a line to',
};

/** “has a line to “Offset”, and 3 more places”. Enough to know why it is not chosen. */
function whereElse(places: readonly UsePlace[], concepts: ReadonlyMap<Id, Concept>): string {
  const [first, ...more] = new Set(
    places.flatMap(({ kind, conceptId }) => {
      const concept = concepts.get(conceptId);
      return concept ? [`${WORDS[kind]} “${nameOf(concept)}”`] : [];
    }),
  );
  return [first, ...(more.length > 0 ? [`and ${plural(more.length, 'more place')}`] : [])].join(
    ', ',
  );
}
