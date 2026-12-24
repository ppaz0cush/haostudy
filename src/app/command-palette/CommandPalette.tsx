import {
  BookOpen,
  Command as CommandIcon,
  GraduationCap,
  Hash,
  Keyboard,
  Lightbulb,
  MessageCircleQuestion,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sun,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { useDeferredValue, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { selectTopics, useEntities } from '@/data';
import { rankByText, type ColorName } from '@/domain';
import { openNewConcept, openNewQuestion } from '@/features/knowledge';
import { peekHref, routes, usePeek, type PeekTarget } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { useCommandRegistry, type Command } from '@/shared/lib/commands';
import { setPreferences, useResolvedTheme } from '@/shared/preferences';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { Dialog } from '@/shared/ui/Dialog';
import { Dot } from '@/shared/ui/Tag';
import { toggleSidebar, useDialogs } from '../shell/shell-store';

interface Result {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  tone?: ColorName;
  shortcut?: string;
  /** `newTab` is true for Ctrl+Enter and Ctrl+click. */
  run: (newTab: boolean) => void;
}

const LIMIT = 7;

/** Finds any concept, question, board or topic by name, and runs commands. */
export default function CommandPalette({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);
  // Typing stays responsive while results for a large workspace are ranked.
  const results = useResults(useDeferredValue(query.trim()));
  const index = Math.min(active, results.length - 1);

  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const run = (result: Result | undefined, newTab: boolean) => {
    if (!result) return;
    onClose();
    // Let the dialog return the focus first; the action may move it again.
    setTimeout(() => result.run(newTab));
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Search and commands"
      hideTitle
      className="w-[min(38rem,calc(100vw-2rem))]"
    >
      <div className="flex items-center gap-2.5 border-b border-line px-3.5">
        <Search size={16} aria-hidden className="text-fg-faint" />
        <input
          autoFocus
          role="combobox"
          aria-label="Search"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={`${listId}-${index}`}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search concepts, questions, boards, topics or commands"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const step = event.key === 'ArrowDown' ? 1 : -1;
              setActive((index + step + results.length) % Math.max(1, results.length));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              run(results[index], event.ctrlKey || event.metaKey);
            }
          }}
          className="h-11 flex-1 bg-transparent text-lg outline-none"
        />
      </div>
      <div
        ref={list}
        id={listId}
        role="listbox"
        aria-label="Results"
        className="min-h-0 overflow-y-auto p-1.5"
      >
        {results.length === 0 && (
          <p className="px-2.5 py-4 text-fg-faint">Nothing found for “{query}”.</p>
        )}
        {results.map((result, position) => (
          <div key={result.id}>
            {results[position - 1]?.group !== result.group && (
              <div className="px-2 pt-2 pb-1 text-xs font-medium text-fg-faint">{result.group}</div>
            )}
            <div
              id={`${listId}-${position}`}
              role="option"
              tabIndex={-1}
              aria-selected={position === index}
              onPointerMove={() => setActive(position)}
              onClick={(event) => run(result, event.ctrlKey || event.metaKey)}
              className={cn(
                'flex h-8 items-center gap-2.5 rounded-md px-2',
                position === index && 'bg-active',
              )}
            >
              {result.tone ? (
                <Dot tone={result.tone} className="mx-[3px]" />
              ) : (
                <result.icon size={14} aria-hidden className="shrink-0 text-fg-muted" />
              )}
              <span className="min-w-0 flex-1 truncate">{result.label}</span>
              {result.hint && (
                <span className="max-w-52 truncate text-xs text-fg-faint">{result.hint}</span>
              )}
              {result.shortcut && (
                <span className="text-xs text-fg-faint">{formatShortcut(result.shortcut)}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </Dialog>
  );
}

function useResults(query: string): Result[] {
  const navigate = useNavigate();
  const { open } = usePeek();
  const entities = useEntities();
  const topics = selectTopics(entities);
  const commands = useGeneralCommands();
  const pages = useCommandRegistry((state) => state.pages);

  const go = (path: string) => (newTab: boolean) => {
    if (newTab) window.open(path, '_blank');
    else void navigate(path);
  };
  const peek = (target: PeekTarget) => (newTab: boolean) => {
    if (newTab) window.open(peekHref(target), '_blank');
    else open(target);
  };
  const toResult =
    (group: string) =>
    (command: Command): Result => ({
      ...command,
      group,
      icon: command.icon ?? CommandIcon,
    });
  const topicName = (ids: readonly string[]) => entities.topics.get(ids[0] ?? '')?.name;
  const isActive = (entity: { archivedAt: string | null }) => entity.archivedAt === null;

  const pageCommands = pages.flat().map(toResult('On this page'));
  const generalCommands = commands.map(toResult('Commands'));
  if (!query) return [...pageCommands, ...generalCommands];

  const byLabel = (items: Result[]) => rankByText(items, query, (item) => item.label, LIMIT);
  return [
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
      icon: Lightbulb,
      run: peek({ type: 'concept', id: concept.id }),
    })),
    ...rankByText(topics, query, ({ name }) => name, 4).map((topic): Result => ({
      id: topic.id,
      group: 'Topics',
      label: topic.name,
      icon: Hash,
      tone: topic.color,
      run: go(routes.topic(topic.id)),
    })),
    ...rankByText(entities.boards.values(), query, ({ name }) => name, 5).map((board): Result => ({
      id: board.id,
      group: 'Boards',
      label: board.name,
      icon: Workflow,
      run: go(routes.board(board.id)),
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
      icon: MessageCircleQuestion,
      run: peek({ type: 'question', id: question.id }),
    })),
    ...byLabel(pageCommands),
    ...byLabel(generalCommands),
  ];
}

function useGeneralCommands(): Command[] {
  const navigate = useNavigate();
  const { open } = usePeek();
  const theme = useResolvedTheme();
  const visit = (path: string) => () => void navigate(path);
  return [
    {
      id: 'new-concept',
      label: 'New concept',
      icon: Plus,
      shortcut: SHORTCUTS.newConcept.keys,
      run: () => openNewConcept({ open: (id) => open({ type: 'concept', id }) }),
    },
    {
      id: 'new-question',
      label: 'New question',
      icon: Plus,
      shortcut: SHORTCUTS.newQuestion.keys,
      run: () => openNewQuestion({ open: (id) => open({ type: 'question', id }) }),
    },
    {
      id: 'go-knowledge',
      label: 'Go to Knowledge',
      icon: BookOpen,
      shortcut: SHORTCUTS.goKnowledge.keys,
      run: visit(routes.knowledge),
    },
    {
      id: 'go-questions',
      label: 'Go to Questions',
      icon: MessageCircleQuestion,
      shortcut: SHORTCUTS.goQuestions.keys,
      run: visit(routes.questions),
    },
    {
      id: 'go-boards',
      label: 'Go to Boards',
      icon: Workflow,
      shortcut: SHORTCUTS.goBoards.keys,
      run: visit(routes.boards),
    },
    {
      id: 'go-revision',
      label: 'Start a revision session',
      icon: GraduationCap,
      shortcut: SHORTCUTS.goRevision.keys,
      run: visit(routes.revision),
    },
    {
      id: 'go-settings',
      label: 'Open settings',
      icon: Settings,
      shortcut: SHORTCUTS.goSettings.keys,
      run: visit(routes.settings()),
    },
    {
      id: 'theme',
      label: theme === 'dark' ? 'Use light theme' : 'Use dark theme',
      icon: theme === 'dark' ? Sun : Moon,
      run: () => setPreferences({ theme: theme === 'dark' ? 'light' : 'dark' }),
    },
    {
      id: 'sidebar',
      label: 'Toggle sidebar',
      icon: PanelLeft,
      shortcut: SHORTCUTS.toggleSidebar.keys,
      run: toggleSidebar,
    },
    {
      id: 'shortcuts',
      label: 'Keyboard shortcuts',
      icon: Keyboard,
      shortcut: SHORTCUTS.help.keys,
      run: () => useDialogs.setState({ open: 'shortcuts' }),
    },
  ];
}
