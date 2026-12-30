import { FileText, PanelRight, Workflow } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useWiki } from '@/data';
import { articleTitle, articleTree, diagramsOf, type Id, type Section } from '@/domain';
import { copyLink, routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { openMenu } from '@/shared/ui/overlays';
import { Toggle } from './ArticleTree';
import { useReader } from './wiki-view';

interface OutlineProps {
  articleId: Id;
  sections: readonly Section[];
  presentId: Id | null;
  onChoose: (section: Section) => void;
}

/** The headings to show, and whether there are others below them. */
function withoutFolded(sections: readonly Section[], folded: readonly Id[]) {
  let hiddenBelow = Infinity;
  return sections.flatMap((section, index) => {
    const { blockId, depth } = section;
    if (depth > hiddenBelow) return [];
    const hasParts = (sections[index + 1]?.depth ?? 0) > depth;
    hiddenBelow = hasParts && folded.includes(blockId) ? depth : Infinity;
    return [{ section, hasParts }];
  });
}

/** The numbered headings of an article. A mark says which ones have a diagram. */
export function Outline({ articleId, sections, presentId, onChoose }: OutlineProps) {
  const folded = useReader((state) => state.foldedSections);
  const present = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (presentId) present.current?.scrollIntoView({ block: 'nearest' });
  }, [presentId]);
  if (sections.length === 0) {
    return (
      <p className="px-2 text-fg-faint">
        The headings of the text appear here. Write some in “Full notes”.
      </p>
    );
  }
  return (
    <ul aria-label="Outline">
      {withoutFolded(sections, folded).map(({ section, hasParts }) => {
        const { blockId, depth, number, text, diagramIds } = section;
        const isFolded = folded.includes(blockId);
        const isPresent = blockId === presentId;
        return (
          <li key={blockId} style={{ paddingLeft: depth * 16 }} className="flex items-start">
            {hasParts ? (
              <span className="pt-1">
                <Toggle
                  label={`Below ${text}`}
                  isOpen={!isFolded}
                  onToggle={() =>
                    useReader.setState({
                      foldedSections: isFolded
                        ? folded.filter((id) => id !== blockId)
                        : [...folded, blockId],
                    })
                  }
                />
              </span>
            ) : (
              <span className="w-5.5 shrink-0" />
            )}
            <button
              onContextMenu={(event) => {
                event.preventDefault();
                openMenu({ x: event.clientX, y: event.clientY }, [
                  copyLink(routes.article(articleId, { blockId })),
                ]);
              }}
              ref={isPresent ? present : undefined}
              type="button"
              aria-current={isPresent ? 'location' : undefined}
              onClick={() => onChoose(section)}
              className={cn(
                'flex min-w-0 flex-1 items-start gap-2 rounded-md px-1.5 py-1 text-left leading-5.5 hover:bg-hover',
                isPresent
                  ? 'bg-active font-medium text-fg'
                  : depth === 0
                    ? 'text-fg'
                    : 'text-fg-muted',
              )}
            >
              <span className="shrink-0 text-fg-faint tabular-nums">{number}</span>
              <span className="min-w-0 flex-1 wrap-anywhere">{text}</span>
              {diagramIds.length > 0 && (
                <Workflow
                  size={13}
                  aria-label="Has a diagram"
                  className="mt-1 shrink-0 text-accent"
                />
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** What else belongs to an article: its diagrams, and the articles in it. */
export function Belongings({ id, currentDiagramId }: { id: Id; currentDiagramId?: Id }) {
  const articles = useWiki((state) => state.articles);
  const diagrams = useWiki((state) => state.diagrams);
  const inside = articleTree(articles).get(id) ?? [];
  const own = diagramsOf(diagrams.values(), id);
  return (
    <>
      {own.length > 0 && (
        <Group title="Diagrams">
          {own.map((diagram) => (
            <Entry
              key={diagram.id}
              to={routes.article(id, { diagramId: diagram.id })}
              icon={<PanelRight size={13} aria-hidden />}
              isCurrent={diagram.id === currentDiagramId}
            >
              {diagram.name}
            </Entry>
          ))}
        </Group>
      )}
      {inside.length > 0 && (
        <Group title="Articles inside">
          {inside.map((article) => (
            <Entry
              key={article.id}
              to={routes.article(article.id)}
              icon={<FileText size={13} aria-hidden />}
            >
              {articleTitle(article)}
            </Entry>
          ))}
        </Group>
      )}
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-4 border-t border-line pt-3">
      <h3 className="mb-1 px-1.5 text-xs font-medium text-fg-faint">{title}</h3>
      {children}
    </section>
  );
}

function Entry({
  to,
  icon,
  isCurrent,
  children,
}: {
  to: string;
  icon: ReactNode;
  isCurrent?: boolean;
  children: string;
}) {
  return (
    <Link
      to={to}
      aria-current={isCurrent ? 'true' : undefined}
      className={cn(
        'flex min-h-7 items-center gap-2 rounded-md px-1.5 py-0.5 text-fg-muted hover:bg-hover hover:text-fg',
        isCurrent && 'text-fg',
      )}
    >
      <span className="shrink-0 text-fg-faint">{icon}</span>
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </Link>
  );
}
