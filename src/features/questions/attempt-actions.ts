import { createDocument, transact, undoHandle } from '@/data';
import {
  beginAttempt,
  correctReview,
  deleteAttempts,
  linesToBlocks,
  rateAttempt,
  updateAttempt,
  type Attempt,
  type Confidence,
  type Id,
} from '@/domain';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { forgetClock, useAttemptClocks } from './attempt-clock';
import { questionActions } from './question-actions';

const MINUTES = [15, 20, 30, 45, 60, 90] as const;

const writeText = (id: Id, documentId: Id) =>
  transact({ label: 'Write attempt', undoable: false }, (tx) =>
    updateAttempt(tx, id, { documentId }),
  );

/** All changes to attempts made from the interface, with their wording and undo. */
export const attemptActions = {
  writeText,

  /** Goes on with what was sketched already. Returns null when the question does not exist any more. */
  begin(questionId: Id, sketch = ''): Id | null {
    const { plannedMinutes } = useAttemptClocks.getState();
    const id = transact({ label: 'Begin attempt', undoable: false }, (tx) =>
      beginAttempt(tx, { questionId, plannedMinutes }),
    );
    if (!id) return null;
    forgetClock(id);
    if (sketch.trim()) writeText(id, createDocument(id, linesToBlocks(sketch.trimEnd())));
    return id;
  },

  /** The next attempt gets the same time. */
  chooseTime(anchor: PopupAnchor, { id, plannedMinutes }: Attempt): void {
    const choose = (minutes: number | null) => {
      useAttemptClocks.setState({ plannedMinutes: minutes });
      transact({ label: 'Set time', undoable: false }, (tx) =>
        updateAttempt(tx, id, { plannedMinutes: minutes }),
      );
    };
    openMenu(anchor, [
      { type: 'label', label: 'I want to take' },
      ...MINUTES.map((minutes) => ({
        label: `${minutes} minutes`,
        checked: minutes === plannedMinutes,
        onSelect: () => choose(minutes),
      })),
      {
        label: 'As long as it takes',
        checked: plannedMinutes === null,
        onSelect: () => choose(null),
      },
    ]);
  },

  /** What was reviewed stays reviewed. */
  throwAway({ id }: Attempt): void {
    transact({ label: 'Throw away attempt' }, (tx) => deleteAttempts(tx, [id]));
    toast({
      title: 'Threw the attempt away',
      description: 'It is in the trash.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },

  /** Records how it went, or corrects that. Returns the review. */
  rate({ id, reviewId }: Attempt, confidence: Confidence): Id | null {
    return transact({ label: 'Rate recall' }, (tx) =>
      reviewId && correctReview(tx, reviewId, confidence, { atAnyTime: true })
        ? reviewId
        : rateAttempt(tx, id, confidence),
    );
  },

  /** The attempt stays, and waits for a rating again. */
  takeBack({ reviewId }: Attempt): void {
    if (reviewId) questionActions.removeReview(reviewId);
  },
};
