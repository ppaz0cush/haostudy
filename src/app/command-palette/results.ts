import { File, FileText, Hash, Lightbulb, MessageCircleQuestion, Workflow } from 'lucide-react';
import { useNavigate } from 'react-router';
import { selectSubpages, selectTopics, useEntities, useWiki, type FoundItem } from '@/data';
import { excerptOf, markHits, queryWords, rankByText, withoutTemplates } from '@/domain';
import { PLACES } from '@/features/subpages';
import { placeOfArticle, showArticlesWith } from '@/features/wiki';
import { openTab, peekHref, routes, usePeek, type PeekTarget } from '@/navigation';
import { IS_WIKI, TOPIC_WORDS } from '@/shared/config/space';
import { useCommands } from '../shell/commands';
import type { Result } from './ResultRow';
import type { TextSearch } from './text-search';

const LIMIT = 7;

/** Two lines, with the words in the first one. */
const PASSAGE = { before: 40, length: 180 };

const ICONS = {
  article: FileText,
  concept: Lightbulb,
  question: MessageCircleQuestion,
  topic: Hash,
  subpage: File,
  board: Workflow,
};

/** What a result does when it is chosen. */
function useOpening() {
  const navigate = useNavigate();
  const { open } = usePeek();
  return {
    page: (path: string) => (newTab: boolean) => {
      if (newTab) openTab(path);
      else void navigate(path);
    },
    panel: (target: PeekTarget) => (newTab: boolean) => {
      if (newTab) openTab(peekHref(target));
      else open(target);
    },
  };
}

/** What has the query in its title or name, and commands. */
export function useTitleResults(query: string): Result[] {
  const { page, panel } = useOpening();
  const navigate = useNavigate();
  const showTag = (id: string) => showArticlesWith(id, navigate);
  const entities = useEntities();
  const articles = useWiki((state) => state.articles);
  // All hooks come first. With other work between them, React Compiler does not remember the results, and everything would be ranked
  // again with every key. Nothing reports that.
  const allCommands = useCommands();
  const topics = selectTopics(entities);
  const subpages = selectSubpages(entities);
  const commands = allCommands.map((command): Result => ({ ...command, group: 'Commands' }));

  const topicName = (ids: readonly string[]) => entities.topics.get(ids[0] ?? '')?.name;
  const isActive = (entity: { archivedAt: string | null }) => entity.archivedAt === null;

  if (!query) return commands;

  return [
    ...rankByText(withoutTemplates(articles).values(), query, ({ title }) => title, LIMIT).map(
      (article): Result => ({
        id: article.id,
        group: 'Wiki',
        label: article.title,
        hint: placeOfArticle(article, entities.subpages),
        icon: ICONS.article,
        run: page(routes.article(article.id)),
      }),
    ),
    ...rankByText(
      [...entities.concepts.values()].filter(isActive),
      query,
      ({ title }) => title,
      LIMIT,
    ).map((concept): Result => ({
      id: concept.id,
      group: 'Concepts',
      label: concept.title,
      hint: topicName(concept.topicIds),
      icon: ICONS.concept,
      run: panel({ type: 'concept', id: concept.id }),
    })),
    ...rankByText(subpages, query, ({ name }) => name, 5).map((subpage): Result => ({
      id: subpage.id,
      group: 'Pages',
      label: subpage.name,
      hint: [PLACES[subpage.scope].name, entities.subpages.get(subpage.parentId ?? '')?.name]
        .filter(Boolean)
        .join(' / '),
      icon: ICONS.subpage,
      run: page(routes.subpage(subpage)),
    })),
    ...rankByText(topics, query, ({ name }) => name, 4).map((topic): Result => ({
      id: topic.id,
      group: TOPIC_WORDS.title,
      label: topic.name,
      icon: ICONS.topic,
      tone: topic.color,
      run: IS_WIKI ? () => showTag(topic.id) : page(routes.topic(topic.id)),
    })),
    ...rankByText(entities.boards.values(), query, ({ name }) => name, 5).map((board): Result => ({
      id: board.id,
      group: 'Boards',
      label: board.name,
      icon: ICONS.board,
      run: page(routes.board(board.id)),
    })),
    ...rankByText(
      [...entities.questions.values()].filter(isActive),
      query,
      ({ title }) => title,
      LIMIT,
    ).map((question): Result => ({
      id: question.id,
      group: 'Questions',
      label: question.title,
      hint: topicName(question.topicIds),
      icon: ICONS.question,
      run: panel({ type: 'question', id: question.id }),
    })),
    ...rankByText(commands, query, ({ label }) => label, LIMIT),
  ];
}

/** What has the words somewhere else. What `titles` show already does not come twice. */
export function useTextResults(found: TextSearch | null, titles: readonly Result[]): Result[] {
  const opening = useOpening();
  const { concepts, questions, topics, boards } = useEntities();
  if (!found?.page) return [];

  const { page } = found;
  const words = queryWords(found.query);
  const items = page.items.filter(({ id }) => titles.every((title) => title.id !== id));
  const total = page.total - (page.items.length - items.length);
  const group = total > items.length ? `In texts · ${items.length} of ${total}` : 'In texts';

  return items.flatMap((item): Result[] => {
    const { type, id, title: label } = item;
    const common = { id, group, label, icon: ICONS[type], ...describe(item, words) };
    if (type === 'topic' || type === 'board') {
      const known = { topic: topics, board: boards }[type].has(id);
      return known ? [{ ...common, run: opening.page(routes[type](id)) }] : [];
    }
    const owner = { concept: concepts, question: questions }[type].get(id);
    // Something that another computer has just created is not here yet, and could not be opened.
    if (!owner) return [];
    const blockId = item.foundIn === 'description' ? undefined : (item.blockId ?? undefined);
    return [
      {
        ...common,
        hint: topics.get(owner.topicIds[0] ?? '')?.name,
        run: opening.panel({ type, id, blockId }),
      },
    ];
  });
}

/** Says where the words are. An answer and the note about it are only named, because nothing may give them away. */
function describe(
  { type, foundIn, description, excerpt }: FoundItem,
  words: readonly string[],
): Pick<Result, 'place' | 'passage'> {
  if (type === 'question') {
    const places = { description: 'In the note', drawing: 'In a drawing of the answer' } as const;
    return { place: foundIn in places ? places[foundIn as keyof typeof places] : 'In the answer' };
  }
  const text = foundIn === 'description' ? description : (excerpt ?? description);
  return {
    place: foundIn === 'drawing' ? 'In a drawing' : undefined,
    passage: markHits(excerptOf(text, words, PASSAGE), words),
  };
}
