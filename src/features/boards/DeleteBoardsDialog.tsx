import { useEffect, useState } from 'react';
import { findOnlyHere, useEntities, type OnlyHere } from '@/data';
import { onOneLine, type Concept, type Id } from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { plural, reasonOf } from '@/shared/lib/format';
import { BoxedList } from '@/shared/ui/BoxedList';
import { Button } from '@/shared/ui/Button';
import { Checkbox } from '@/shared/ui/controls';
import { Dialog } from '@/shared/ui/Dialog';
import { Loading, LoadProblem } from '@/shared/ui/feedback';
import {
  closeBoardDeletion,
  deleteWithConcepts,
  deletionLabel,
  useBoardDeletion,
} from './delete-boards';

type Request = NonNullable<ReturnType<typeof useBoardDeletion.getState>['request']>;

/** On every page whose menus delete boards together with their concepts. Closes with that page. */
export function DeleteBoardsDialog() {
  const request = useBoardDeletion((state) => state.request);
  useEffect(() => closeBoardDeletion, []);
  return request && <Deletion request={request} />;
}

function Deletion({ request }: { request: Request }) {
  const [names] = useState(() => namesOf(request.boardIds));
  const {
    value: found,
    problem,
    reload,
  } = useLoaded(request, ({ boardIds }) => findOnlyHere(boardIds));
  const [kept, setKept] = useState<ReadonlySet<Id>>(new Set());
  const [isDeleting, setIsDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const ticked = new Set((found?.going ?? []).flatMap(({ id }) => (kept.has(id) ? [] : [id])));

  const confirm = async () => {
    if (!found || isDeleting) return;
    setIsDeleting(true);
    setFailure(null);
    try {
      await deleteWithConcepts(request, found, ticked);
    } catch (error) {
      setFailure(reasonOf(error));
    }
    setIsDeleting(false);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && closeBoardDeletion()}
      title={names.length === 1 ? `Delete board “${names[0]}”` : `Delete ${names.length} boards`}
      description={`${names.length === 1 ? 'Its concepts go' : 'Their concepts go'} as well, unless something else uses them. You can bring everything back from the trash.`}
      className="w-[min(34rem,calc(100vw-2rem))]"
      footer={
        <>
          <Button onClick={closeBoardDeletion}>Cancel</Button>
          <Button
            variant="danger"
            disabled={!found}
            aria-busy={isDeleting}
            onClick={() => void confirm()}
          >
            {deletionLabel(found?.boards.length ?? names.length, ticked.size)}
          </Button>
        </>
      }
    >
      <div
        inert={isDeleting}
        className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pt-1 pb-2"
      >
        {failure && (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-danger">
            Nothing was deleted. {failure}
          </p>
        )}
        {found ? (
          <Contents found={found} ticked={ticked} onKeep={setKept} />
        ) : problem ? (
          <LoadProblem reason={problem} onRetry={reload} />
        ) : (
          <Loading label="Looking where else the concepts are used…" />
        )}
      </div>
    </Dialog>
  );
}

const namesOf = (ids: readonly Id[]): string[] => {
  const { boards } = useEntities.getState();
  return ids.flatMap((id) => boards.get(id)?.name ?? []);
};

interface ContentsProps {
  found: OnlyHere;
  ticked: ReadonlySet<Id>;
  onKeep: (ids: ReadonlySet<Id>) => void;
}

function Contents({ found: { going, staying, questions }, ticked, onKeep }: ContentsProps) {
  const relationships = useEntities((state) => state.relationships);
  const keptIds = going.flatMap(({ id }) => (ticked.has(id) ? [] : [id]));
  // Whatever leads elsewhere has kept its concept, so these are connections with a concept of the board that stays.
  const lost = [...relationships.values()].filter(
    ({ sourceId, targetId }) => ticked.has(sourceId) !== ticked.has(targetId),
  ).length;
  return (
    <>
      {going.length === 0 && (
        <p className="text-fg-muted">
          {staying.length === 0
            ? 'There are no concepts here that could go.'
            : 'No concept goes: something else uses each of them.'}
        </p>
      )}
      {going.length > 0 && (
        <BoxedList
          label="Concepts that go"
          count={ticked.size}
          lead={
            <Checkbox
              label="All concepts"
              checked={keptIds.length === 0}
              indeterminate={ticked.size > 0 && keptIds.length > 0}
              onCheckedChange={() =>
                onKeep(new Set(keptIds.length > 0 ? [] : going.map(({ id }) => id)))
              }
            />
          }
        >
          {going.map((concept) => (
            <li key={concept.id}>
              <label className="flex items-center gap-2 py-0.5 select-none">
                <Checkbox
                  label={titleOf(concept)}
                  checked={ticked.has(concept.id)}
                  onCheckedChange={(checked) =>
                    onKeep(
                      new Set(
                        checked
                          ? keptIds.filter((id) => id !== concept.id)
                          : [...keptIds, concept.id],
                      ),
                    )
                  }
                />
                <span className="truncate">{titleOf(concept)}</span>
              </label>
            </li>
          ))}
        </BoxedList>
      )}
      {(lost > 0 || (keptIds.length > 0 && ticked.size > 0)) && (
        <p className="text-fg-muted">
          {[
            ...(lost > 0
              ? [
                  `${plural(lost, 'connection')} with what stays ${lost === 1 ? 'goes' : 'go'}, too.`,
                ]
              : []),
            ...(keptIds.length > 0
              ? ['In the texts that you keep, links to deleted concepts lead nowhere.']
              : []),
          ].join(' ')}
        </p>
      )}
      {staying.length > 0 && (
        <BoxedList label="Concepts that stay" count={staying.length}>
          {staying.map(({ concept, reasons }) => (
            <li key={concept.id} className="py-0.5 wrap-anywhere">
              {titleOf(concept)} <span className="text-fg-muted">{summaryOf(reasons)}</span>
            </li>
          ))}
        </BoxedList>
      )}
      {questions.length > 0 && (
        <p className="text-fg-muted">
          {questions.length === 1
            ? `The question “${onOneLine(questions[0]!.title)}” stays.`
            : `${plural(questions.length, 'question')} that shapes lead to stay.`}{' '}
          Questions are never deleted with a board.
        </p>
      )}
    </>
  );
}

const titleOf = ({ title, archivedAt }: Concept) =>
  `${onOneLine(title) || '(no title)'}${archivedAt ? ' (archived)' : ''}`;

const MOST_REASONS = 3;
/** Enough to know why. */
const summaryOf = (reasons: readonly string[]) =>
  [
    ...reasons.slice(0, MOST_REASONS),
    ...(reasons.length > MOST_REASONS ? [`and ${reasons.length - MOST_REASONS} more`] : []),
  ].join(', ');
