import {
  Archive,
  ArchiveRestore,
  GraduationCap,
  Lightbulb,
  MessageCircleQuestion,
  Tags,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useEntities } from '@/data';
import { filterQuestions, type Id } from '@/domain';
import { openNewQuestion } from '@/features/knowledge';
import { TableWorkspace, useTableView } from '@/features/table-views';
import { routes, usePeek } from '@/navigation';
import { Button } from '@/shared/ui/Button';
import { startPractice } from './practice-session';
import { questionActions, questionMenu } from './question-actions';
import {
  questionTableView,
  topicQuestionTableView,
  useQuestionColumns,
  useQuestionGroupings,
} from './question-table';
import { QuestionFilters } from './QuestionFilters';

/** All questions, or those of one topic when the table is part of a topic page. */
export function QuestionTable({ topicId }: { topicId?: Id }) {
  const navigate = useNavigate();
  const { open } = usePeek();
  const questions = useEntities((state) => state.questions);
  const topics = useEntities((state) => state.topics);
  const view = useTableView(topicId ? topicQuestionTableView : questionTableView);
  const { filter } = view;
  const [renamingId, setRenamingId] = useState<Id | null>(null);
  const columns = useQuestionColumns({ renamingId, onRenamed: () => setRenamingId(null) });
  const groupings = useQuestionGroupings();

  const rows = useMemo(
    () =>
      filterQuestions(questions.values(), topicId ? { ...filter, topicIds: [topicId] } : filter),
    [questions, filter, topicId],
  );
  const openQuestion = (id: Id) => open({ type: 'question', id });
  const practice = (questionIds: readonly Id[]) => {
    const [first, ...others] = topicId ? [topicId] : filter.topicIds;
    const topic = others.length === 0 ? topics.get(first ?? '')?.name : undefined;
    startPractice(topic ?? 'Selected questions', questionIds);
    void navigate(routes.practice);
  };

  return (
    <TableWorkspace
      noun="question"
      icon={MessageCircleQuestion}
      embedded={topicId !== undefined}
      view={view}
      rows={rows}
      columns={columns}
      groupings={groupings}
      filters={<QuestionFilters view={view} embedded={topicId !== undefined} />}
      onCreate={() =>
        openNewQuestion({
          topicIds: topicId ? [topicId] : filter.topicIds,
          conceptIds: filter.conceptIds,
          open: openQuestion,
        })
      }
      renderActions={(orderedIds) => (
        <Button
          size="sm"
          icon={GraduationCap}
          disabled={orderedIds.length === 0}
          title="Go through these questions one by one, in this order"
          onClick={() => practice(orderedIds)}
        >
          <span className="@max-xl:sr-only">Practice these</span>
        </Button>
      )}
      getMenu={(menuRows, anchor) =>
        questionMenu(menuRows, {
          anchor,
          open: openQuestion,
          rename: setRenamingId,
          navigate: (path) => void navigate(path),
        })
      }
      rowKeys={{
        F2: ({ id }) => setRenamingId(id),
        p: ({ id, priority }, cell) =>
          questionActions.choosePriority(cell('priority'), [id], priority),
        d: ({ id, difficulty }, cell) =>
          questionActions.chooseDifficulty(cell('difficulty'), [id], difficulty),
        r: ({ id, confidence }, cell) =>
          questionActions.chooseConfidence(cell('confidence'), [id], confidence),
        t: ({ id }, cell) => questionActions.chooseTopics(cell('topics'), [id]),
      }}
      renderBulkActions={(ids) => (
        <>
          <Button size="sm" icon={GraduationCap} onClick={() => practice(ids)}>
            Practice these
          </Button>
          <Button
            size="sm"
            onClick={(event) => questionActions.choosePriority(event.currentTarget, ids)}
          >
            Priority
          </Button>
          <Button
            size="sm"
            onClick={(event) => questionActions.chooseDifficulty(event.currentTarget, ids)}
          >
            Difficulty
          </Button>
          <Button
            size="sm"
            onClick={(event) => questionActions.chooseConfidence(event.currentTarget, ids)}
          >
            Confidence
          </Button>
          <Button
            size="sm"
            icon={Tags}
            onClick={(event) => questionActions.chooseTopics(event.currentTarget, ids)}
          >
            Add topics
          </Button>
          <Button
            size="sm"
            icon={Lightbulb}
            onClick={(event) => questionActions.chooseConcepts(event.currentTarget, ids)}
          >
            Add knowledge
          </Button>
          <Button
            size="sm"
            icon={filter.archived ? ArchiveRestore : Archive}
            onClick={() => questionActions.setArchived(ids, !filter.archived)}
          >
            {filter.archived ? 'Restore' : 'Archive'}
          </Button>
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            onClick={() => questionActions.remove(ids)}
          >
            Delete
          </Button>
        </>
      )}
    />
  );
}
