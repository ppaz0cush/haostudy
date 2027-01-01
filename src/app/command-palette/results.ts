import { File, FileText, Hash, Lightbulb, MessageCircleQuestion, Workflow } from 'lucide-react';
import { useNavigate } from 'react-router';
import { selectSubpages, selectTopics, useEntities, type FoundItem } from '@/data';
import {
  excerptOf,
  markHits,
  matchSearch,
  narrowsSearch,
  queryWords,
  rankByText,
  type Id,
  type SearchFilter,
  type SearchType,
} from '@/domain';
import { showConceptsWith } from '@/features/knowledge';
import { PLACES } from '@/features/subpages';
import { openTab, peekHref, routes, usePeek, type PeekTarget } from '@/navigation';
import { IS_NEW, IS_WIKI, TOPIC_WORDS } from '@/shared/config/space';
import { useCommands } from '../shell/commands';
import type { Result } from './ResultRow';
import type { TextSearch } from './text-search';

const LIMIT = 7;
/** Of each type, when something is filtered. More than somebody would look through. */
const MOST_LISTED = 20;

/** Two lines, with the words in the first one. */
const PASSAGE = { before: 40, length: 180 };

const ICONS = {
  concept: IS_WIKI ? FileText : Lightbulb,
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

/** Whatever has a title or a name. */
type Titled = Parameters<ReturnType<typeof matchSearch>>[1];

interface TitleSearch {
  query: string;
  filter: SearchFilter;
  /** What is on the boards that the filter asks for. */
  onBoards: ReadonlySet<Id>;
  hasCommands: boolean;
}

interface Found {
  results: Result[];
  total: number;
}

interface TitleResults {
  results: Result[];
  /** How many things the filter leaves, as long as no words are typed. Null when nothing is filtered. */
  total: number | null;
}

const { compare } = new Intl.Collator();

/** What has the query in its title or name, and commands. Without words, what a filter leaves is listed by title. */
export function useTitleResults(search: TitleSearch): TitleResults {
  const { query, filter, onBoards, hasCommands } = search;
  const { page, panel } = useOpening();
  const navigate = useNavigate();
  const showTag = (id: string) => {
    showConceptsWith(id);
    void navigate(routes.knowledge);
  };
  const entities = useEntities();
  // All hooks come first. With other work between them, React Compiler does not remember the results, and everything would be ranked
  // again with every key. Nothing reports that.
  const allCommands = useCommands();
  const topics = selectTopics(entities);
  const subpages = selectSubpages(entities);
  const commands = hasCommands
    ? allCommands.map((command): Result => ({ ...command, group: 'Commands' }))
    : [];

  const isNarrowed = narrowsSearch(filter);
  const listed = commands.filter((_, index) => !allCommands[index]?.isHidden);
  if (!query && !isNarrowed) return { results: listed, total: null };

  const topicName = (ids: readonly string[]) => entities.topics.get(ids[0] ?? '')?.name;
  const isActive = (entity: { archivedAt: string | null }) => entity.archivedAt === null;
  const fits = matchSearch(filter, onBoards);

  const find = <T extends Titled>(
    type: SearchType,
    group: string,
    items: Iterable<T>,
    limit: number,
    titleOf: (item: T) => string,
    show: (item: T) => Omit<Result, 'id' | 'group' | 'icon'>,
  ): Found => {
    const fitting = isNarrowed ? [...items].filter((item) => fits(type, item)) : items;
    const add = (name: string) => (item: T) => ({
      id: item.id,
      group: name,
      icon: ICONS[type],
      ...show(item),
    });
    if (query) {
      const most = isNarrowed ? MOST_LISTED : limit;
      return { results: rankByText(fitting, query, titleOf, most).map(add(group)), total: 0 };
    }
    const all = [...fitting].toSorted((a, b) => compare(titleOf(a), titleOf(b)));
    const isCut = all.length > MOST_LISTED;
    const name = isCut ? `${group} · ${MOST_LISTED} of ${all.length}` : group;
    return { results: all.slice(0, MOST_LISTED).map(add(name)), total: all.length };
  };

  const found = [
    find(
      'concept',
      IS_WIKI ? 'Wiki' : 'Concepts',
      [...entities.concepts.values()].filter(isActive),
      LIMIT,
      ({ title }) => title,
      ({ id, title, topicIds }) => ({
        label: title,
        hint: topicName(topicIds),
        run: panel({ type: 'concept', id }),
      }),
    ),
    find(
      'subpage',
      'Pages',
      subpages,
      5,
      ({ name }) => name,
      (subpage) => ({
        label: subpage.name,
        hint: [PLACES[subpage.scope].name, entities.subpages.get(subpage.parentId ?? '')?.name]
          .filter(Boolean)
          .join(' / '),
        run: page(routes.subpage(subpage)),
      }),
    ),
    find(
      'topic',
      TOPIC_WORDS.title,
      // In Tech and Life, a topic has no page.
      IS_NEW ? [] : topics,
      4,
      ({ name }) => name,
      ({ id, name, color }) => ({
        label: name,
        tone: color,
        run: IS_WIKI ? () => showTag(id) : page(routes.topic(id)),
      }),
    ),
    find(
      'board',
      'Boards',
      entities.boards.values(),
      5,
      ({ name }) => name,
      ({ id, name }) => ({ label: name, run: page(routes.board(id)) }),
    ),
    find(
      'question',
      'Questions',
      [...entities.questions.values()].filter(isActive),
      LIMIT,
      ({ title }) => title,
      ({ id, title, topicIds }) => ({
        label: title,
        hint: topicName(topicIds),
        run: panel({ type: 'question', id }),
      }),
    ),
  ];
  return {
    results: [
      ...found.flatMap(({ results }) => results),
      ...(query ? rankByText(commands, query, ({ label }) => label, LIMIT) : listed),
    ],
    total: query ? null : found.reduce((sum, { total }) => sum + total, 0),
  };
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
