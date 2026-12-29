import { ChevronDown, Ellipsis, GraduationCap, Tag as TagIcon } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  selectConceptsByTopic,
  selectNodesByBoard,
  selectQuestionsByTopic,
  useEntities,
} from '@/data';
import { readinessOf, type Topic } from '@/domain';
import { ConceptTable } from '@/features/knowledge';
import { QuestionTable } from '@/features/questions';
import { TrashLink } from '@/features/history';
import { topicMenu } from '@/features/topics';
import { routes, TOPIC_TABS, type TopicTab } from '@/navigation';
import { HAS_QUESTIONS } from '@/shared/config/space';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { Button, IconButton } from '@/shared/ui/Button';
import { EmptyState, Loading } from '@/shared/ui/feedback';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { Tabs } from '@/shared/ui/Tabs';
import { Dot } from '@/shared/ui/Tag';
import { ConfidenceBar } from './ConfidenceBar';
import { SessionOptions } from './SessionOptions';
import { topicBoards } from './topic-boards';
import { TopicFundamentals } from './TopicFundamentals';

/** Loads the canvas only when someone looks at the graph. */
const TopicGraph = lazy(() => import('./TopicGraph'));

/** Everything about one subject: read the basics, see how it fits together, practice. */
export function TopicPage() {
  const { topicId = '', tab } = useParams();
  const topic = useEntities((state) => state.topics.get(topicId));
  useDocumentTitle(topic?.name);
  if (!topic) {
    return (
      <EmptyState
        icon={TagIcon}
        title="This topic no longer exists"
        description={
          HAS_QUESTIONS
            ? 'Its concepts and questions are still available under Knowledge and Questions.'
            : 'Its concepts are still available under Knowledge.'
        }
        action={<TrashLink />}
        className="flex-1"
      />
    );
  }
  return <Topic key={topic.id} topic={topic} tab={parseTab(tab)} />;
}

const TABS = TOPIC_TABS.filter((tab) => HAS_QUESTIONS || tab !== 'questions');
const parseTab = (value: string | undefined): TopicTab =>
  TABS.find((tab) => tab === value) ?? 'fundamentals';

function Topic({ topic, tab }: { topic: Topic; tab: TopicTab }) {
  const navigate = useNavigate();
  const questions = useEntities(selectQuestionsByTopic).get(topic.id) ?? [];
  const concepts = useEntities(selectConceptsByTopic).get(topic.id) ?? [];
  const boards = useEntities((state) => state.boards);
  const nodesByBoard = useEntities(selectNodesByBoard);
  const readiness = readinessOf(questions);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={
          <h1 className="flex shrink-0 items-center gap-2 text-lg font-semibold">
            <Dot tone={topic.color} className="size-2.5" />
            {topic.name}
          </h1>
        }
        meta={topic.description}
        actions={
          <>
            {questions.length > 0 && (
              <ConfidenceBar
                byConfidence={readiness.byConfidence}
                className="mr-2 w-36 @max-2xl:hidden"
              />
            )}
            <IconButton
              icon={Ellipsis}
              label="Topic actions"
              onClick={(event) =>
                openMenu(event.currentTarget, topicMenu(topic, event.currentTarget))
              }
            />
            {questions.length > 0 && (
              <Button
                size="sm"
                variant="primary"
                icon={GraduationCap}
                onClick={(event) =>
                  openPopover(event.currentTarget, (close) => (
                    <div className="w-76 p-4">
                      <SessionOptions topicIds={[topic.id]} onStart={close} />
                    </div>
                  ))
                }
              >
                Practice
                <ChevronDown size={13} aria-hidden />
              </Button>
            )}
          </>
        }
      />
      <Tabs
        label="Topic"
        value={tab}
        onValueChange={(next) => void navigate(routes.topic(topic.id, next))}
        items={[
          {
            value: 'fundamentals' as const,
            label: 'Fundamentals',
            count: topic.fundamentalConceptIds.length,
          },
          {
            value: 'graph' as const,
            label: 'Boards',
            count: topicBoards(topic.id, boards.values(), nodesByBoard).length,
          },
          { value: 'questions' as const, label: 'Questions', count: questions.length },
          { value: 'concepts' as const, label: 'Concepts', count: concepts.length },
        ].filter(({ value }) => TABS.includes(value))}
        className="px-3"
      />
      {tab === 'fundamentals' && <TopicFundamentals topic={topic} />}
      {tab === 'graph' && (
        <Suspense fallback={<Loading />}>
          <TopicGraph topic={topic} />
        </Suspense>
      )}
      {tab === 'questions' && <QuestionTable topicId={topic.id} />}
      {tab === 'concepts' && <ConceptTable topicId={topic.id} />}
    </div>
  );
}
