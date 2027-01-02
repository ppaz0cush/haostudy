import {
  ChevronDown,
  FileText,
  Folder,
  LayoutTemplate,
  Lightbulb,
  MessageCircleQuestion,
  Table2,
  type LucideIcon,
} from 'lucide-react';
import { useEntities, type FoundItem } from '@/data';
import {
  containsWords,
  excerptOf,
  foundAs,
  GRAPH_FORMAT,
  isCalled,
  itemsIn,
  markHits,
  matchSearch,
  MINDMAP_FORMAT,
  namesOf,
  narrowsSearch,
  normalizeText,
  onOneLine,
  QUESTION_TYPE_ID,
  queryWords,
  rankByText,
  rankConcepts,
  TEMPLATE_TYPE_ID,
  WIKI_TYPE_ID,
  type Concept,
  type Id,
  type SearchFilter,
} from '@/domain';
import { goTo, openConcept, openTab, routes } from '@/navigation';
import { useCommands } from '../shell/commands';
import type { Result } from './ResultRow';
import type { TextSearch } from './text-search';

interface TitleSearch {
  query: string;
  filter: SearchFilter;
  hasCommands: boolean;
  /** How often he has asked for more names. */
  more: number;
  onMore: () => void;
}

interface TitleResults {
  results: Result[];
  /** How many things the filter leaves, as long as no words are typed. Null when nothing is filtered. */
  total: number | null;
}

const LIMIT = 12;
/** So many come with each “Show more”. */
const STEP = 30;
/** When only a filter says what is looked for. More than somebody would look through. */
const MOST_LISTED = 30;
const PASSAGE = { before: 40, length: 180 };

const ICONS: Readonly<Record<Id, LucideIcon>> = {
  [QUESTION_TYPE_ID]: MessageCircleQuestion,
  [WIKI_TYPE_ID]: FileText,
  [TEMPLATE_TYPE_ID]: LayoutTemplate,
};

/** A name can have several lines, and lists show the first one. */
const firstLine = (text: string): string =>
  text
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean) ?? '(no name)';

const openPage = (path: string) => (newTab: boolean) => (newTab ? openTab(path) : goTo(path));
/** For every result that is a concept, wherever its words were found. */
const explore = (id: Id) => openPage(routes.explore(id));

/** How many passages are asked for. What fits below the names, at first. The server gives 50 at most. */
export const textLimit = (more: number): number => Math.min(8 + more * 21, MOST_PASSAGES);
const MOST_PASSAGES = 50;

/** At the end of a group that goes on. Nothing when all of it is there. */
function moreOf(group: string, shown: number, total: number, onMore: () => void): Result[] {
  if (shown >= total) return [];
  return [
    {
      id: `more:${group}`,
      group,
      icon: ChevronDown,
      label: 'Show more',
      hint: `${shown} of ${total}`,
      run: onMore,
      isMore: true,
    },
  ];
}

/** How a concept looks in the list: its name, its type and its topics. */
function useConceptLook() {
  const { choices, topics } = useEntities();
  return ({ id, title, typeId, topicIds }: Concept) => ({
    id,
    label: firstLine(title),
    icon: ICONS[typeId ?? ''] ?? Lightbulb,
    hint: [
      choices.get(typeId ?? '')?.name,
      topicIds.flatMap((topicId) => topics.get(topicId)?.name ?? []).join(', '),
    ]
      .filter(Boolean)
      .join(' · '),
  });
}

/** What has the query in its name, and commands. */
export function useTitleResults(search: TitleSearch): TitleResults {
  const { query, filter, hasCommands, more, onMore } = search;
  const entities = useEntities();
  const allCommands = useCommands();
  const look = useConceptLook();
  const { concepts, folders, tableViews } = entities;
  const commands = hasCommands
    ? allCommands.map((command): Result => ({ ...command, group: 'Commands' }))
    : [];
  const listed = commands.filter((_, index) => !allCommands[index]?.isHidden);

  const toFolder = ({ id, name }: { id: Id; name: string }): Result => ({
    id,
    group: 'Folders',
    icon: Folder,
    label: onOneLine(name),
    run: openPage(routes.folder(id)),
  });
  const isNarrowed = narrowsSearch(filter);
  if (!query && !isNarrowed) {
    return { results: [...itemsIn(folders, null).map(toFolder), ...listed], total: null };
  }

  const fits = matchSearch(filter);
  const fitting = [...concepts.values()].filter((concept) => fits('concept', concept));
  const words = queryWords(query);
  const toConcept = (concept: Concept): Result => {
    const otherName = foundAs(query, concept.title, concept.otherNames);
    const shown = { ...look(concept), ...(otherName !== undefined && { otherName }) };
    // The words can be in a line of the name that is not shown.
    const names = normalizeText(`${shown.label} ${otherName ?? ''}`);
    const isShown = words.every((word) => names.includes(word));
    return {
      ...shown,
      group: 'Concepts',
      ...(!isShown && {
        passage: markHits(
          excerptOf(namesOf(concept).map(onOneLine).join(', '), words, PASSAGE),
          words,
        ),
      }),
      run: (newTab) => {
        if (newTab) openTab(routes.concept(concept.id));
        else openConcept(concept.id);
      },
      explore: explore(concept.id),
    };
  };
  if (!query) {
    const all = fitting.toSorted((a, b) => a.title.localeCompare(b.title));
    const listedNow = all.slice(0, MOST_LISTED + more * STEP);
    return {
      results: [
        ...listedNow.map(toConcept),
        ...moreOf('Concepts', listedNow.length, all.length, onMore),
      ],
      total: all.length,
    };
  }
  // A backup can have two concepts with the same name, and then he sees both.
  const sameName = fitting.filter((concept) => isCalled(concept, query)).length;
  const ranked = rankConcepts(fitting, query);
  const found = ranked.slice(0, Math.max(LIMIT + more * STEP, sameName));
  const views = [...tableViews.values()].filter(({ folderId }) => folders.has(folderId));
  return {
    results: [
      ...found.map(toConcept),
      ...moreOf('Concepts', found.length, ranked.length, onMore),
      // A folder and a table view have no topic.
      ...(isNarrowed
        ? []
        : [
            ...rankByText(folders.values(), query, ({ name }) => name, 5).map(toFolder),
            ...rankByText(views, query, ({ name }) => name, 5).map(
              ({ id, name, folderId }): Result => ({
                id,
                group: 'Table views',
                icon: Table2,
                label: onOneLine(name),
                hint: `in ${onOneLine(folders.get(folderId)?.name ?? '')}`,
                run: openPage(routes.folder(folderId, id)),
              }),
            ),
          ]),
      ...rankByText(commands, query, ({ label }) => label, LIMIT),
    ],
    total: null,
  };
}

/** What has the words on its page, in a note, in a drawing or in “Missed”. What `titles` show already does not come twice. */
export function useTextResults(
  found: TextSearch | null,
  titles: readonly Result[],
  onMore: () => void,
): Result[] {
  const concepts = useEntities((state) => state.concepts);
  const look = useConceptLook();
  if (!found?.page) return [];
  const { page } = found;
  const words = queryWords(found.query);
  const items = page.items.filter(({ id }) => titles.every((title) => title.id !== id));
  const total = page.total - (page.items.length - items.length);
  const group = total > items.length ? `On pages · ${items.length} of ${total}` : 'On pages';
  const passages = items.flatMap((item): Result[] => {
    // Something that another computer has just created is not here yet, and could not be opened.
    const concept = concepts.get(item.id);
    if (item.type !== 'concept' || !concept) return [];
    const { foundIn, drawing, missed, excerpt } = item;
    const isMissed = foundIn === 'missed';
    const text = isMissed ? missed : (excerpt ?? missed);
    const blockId = isMissed ? undefined : (item.blockId ?? undefined);
    const drawingId = foundIn === 'drawing' ? drawing?.id : undefined;
    // Some of the words can be in the name only.
    const find = drawingId && words.filter((word) => containsWords(text ?? '', [word])).join(' ');
    return [
      {
        ...look(concept),
        group,
        place: placeOf(item),
        passage: markHits(excerptOf(text, words, PASSAGE), words),
        run: (newTab) => {
          if (newTab) openTab(routes.concept(item.id, blockId, { drawingId, find }));
          else if (drawingId) openConcept(item.id, { show: 'full', blockId, drawingId, find });
          else openConcept(item.id, { blockId });
        },
        explore: explore(item.id),
      },
    ];
  });
  // With the letters that he types, it would come and go.
  const canGoOn = !found.isPending && found.limit < MOST_PASSAGES;
  return canGoOn ? [...passages, ...moreOf(group, items.length, total, onMore)] : passages;
}

const DRAWN: Readonly<Record<string, string>> = {
  [GRAPH_FORMAT]: 'In the knowledge graph',
  [MINDMAP_FORMAT]: 'In the mindmap',
};

/** Where the words are. Nothing for the text of the page itself, because the passage shows it. */
function placeOf({ foundIn, noteOn, drawing }: FoundItem): string | undefined {
  if (foundIn === 'missed') return 'In “Missed”';
  if (foundIn === 'drawing') return DRAWN[drawing?.format ?? ''] ?? 'In the drawing';
  if (noteOn === null) return undefined;
  const on = onOneLine(noteOn);
  return on ? `Note on “${on.length > 40 ? `${on.slice(0, 40).trim()}…` : on}”` : 'In a note';
}
