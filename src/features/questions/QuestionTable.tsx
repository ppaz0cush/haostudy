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
import { filterQuestions, linksToInherit, type Id, type Subpage } from '@/domain';
import { openNewQuestion } from '@/features/knowledge';
import { EMPTY_SUBPAGE, SubpageButtons, subpageActions } from '@/features/subpages';
import { TableWorkspace, useTableView } from '@/features/table-views';
import { routes, usePeek } from '@/navigation';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { startPractice } from './practice-session';
import { questionActions, questionMenu } from './question-actions';
import {
  questionTableView,
  subpageQuestionTableView,
  topicQuestionTableView,
  useQuestionColumns,
  useQuestionGroupings,
} from './question-table';
import { QuestionFilters } from './QuestionFilters';

interface QuestionTableProps {
  /** Only those of one topic, as part of its page. */
  topicId?: Id;
  /** Only what was put on this page in Questions. */
  subpage?: Subpage | undefined;
}

/** All questions, or some of them. */
export function QuestionTable({ topicId, subpage }: QuestionTableProps) {
  const subpageId = subpage?.id;
  const navigate = useNavigate();
  const { open } = usePeek();
  const questions = useEntities((state) => state.questions);
  const topics = useEntities((state) => state.topics);
  const view = useTableView(
    topicId
      ? topicQuestionTableView
      : subpageId
        ? subpageQuestionTableView(subpageId)
        : questionTableView,
  );
  const { filter } = view;
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const columns = useQuestionColumns({ renamingKey, onRenamed: () => setRenamingKey(null) });
  const groupings = useQuestionGroupings();

  const rows = useMemo(
    () =>
      filterQuestions(
        subpageId
          ? [...questions.values()].filter(({ subpageIds }) => subpageIds.includes(subpageId))
          : questions.values(),
        topicId ? { ...filter, topicIds: [topicId], topicMatch: 'any' } : filter,
      ),
    [questions, filter, topicId, subpageId],
  );
  const { topicIds, topicMatch, conceptIds, conceptMatch, advanced } = filter;
  /** What a new question gets. */
  const inherited = topicId
    ? linksToInherit([topicId], 'any', advanced, 'topics')
    : linksToInherit(topicIds, topicMatch, advanced, 'topics');
  const openQuestion = (id: Id) => open({ type: 'question', id });
  const practice = (questionIds: readonly Id[]) => {
    const [first, ...others] = topicId ? [topicId] : inherited;
    const topic = others.length === 0 ? topics.get(first ?? '')?.name : undefined;
    startPractice(subpage?.name ?? topic ?? 'Selected questions', questionIds);
    void navigate(routes.revisionPractice);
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
          topicIds: inherited,
          conceptIds: linksToInherit(conceptIds, conceptMatch, advanced, 'concepts'),
          subpageId,
          open: openQuestion,
        })
      }
      emptyTitle={subpage && EMPTY_SUBPAGE.title}
      emptyDescription={subpage && EMPTY_SUBPAGE.describe('question', 'Questions')}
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
      getMenu={(menuRows, anchor, key) =>
        questionMenu(menuRows, {
          anchor,
          open: openQuestion,
          rename: () => setRenamingKey(key),
          navigate: (path) => void navigate(path),
          subpage,
        })
      }
      rowKeys={{
        [SHORTCUTS.tableRename.keys]: (_, __, key) => setRenamingKey(key),
        [SHORTCUTS.tableStatus.keys]: ({ id, status }, cell) =>
          questionActions.chooseStatus(cell('status'), [id], status),
        [SHORTCUTS.tablePriority.keys]: ({ id, priority }, cell) =>
          questionActions.choosePriority(cell('priority'), [id], priority),
        [SHORTCUTS.tableConfidence.keys]: ({ id, confidence }, cell) =>
          questionActions.chooseConfidence(cell('confidence'), [id], confidence),
        [SHORTCUTS.tableSubpages.keys]: ({ id }, cell) =>
          subpageActions.choose('questions', cell('subpages'), [id]),
        [SHORTCUTS.tableTopics.keys]: ({ id }, cell) =>
          questionActions.chooseTopics(cell('topics'), [id]),
      }}
      renderBulkActions={(ids) => (
        <>
          <Button size="sm" icon={GraduationCap} onClick={() => practice(ids)}>
            Practice these
          </Button>
          <Button
            size="sm"
            onClick={(event) => questionActions.chooseStatus(event.currentTarget, ids)}
          >
            Status
          </Button>
          <Button
            size="sm"
            onClick={(event) => questionActions.choosePriority(event.currentTarget, ids)}
          >
            Priority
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
          <SubpageButtons scope="questions" ids={ids} subpage={subpage} />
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
