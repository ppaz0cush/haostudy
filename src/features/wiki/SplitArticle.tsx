import { Maximize2, Minimize2, Pin, PinOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useWiki } from '@/data';
import { layersOf, sectionsOf, type Article, type Diagram, type Id, type Section } from '@/domain';
import { askAgain, routes, usePagePassage, type ArticlePlace } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { EmptyState } from '@/shared/ui/feedback';
import { ArticleHeader, ArticleTitle } from './ArticleHeader';
import { ArticleMentions } from './ArticleMentions';
import { DiagramPane } from './DiagramPane';
import { Divider } from './Divider';
import { Belongings, Outline } from './Outline';
import { useKeptScroll } from './use-kept-scroll';
import { useReadSection } from './use-read-section';
import { useBlocks, WikiText } from './wiki-text';
import { useReader } from './wiki-view';

const LEFT = [
  { value: 'outline', label: 'Outline' },
  { value: 'notes', label: 'Full notes' },
] as const;
const RIGHT = [
  { value: 'diagram', label: 'Diagram' },
  { value: 'notes', label: 'Notes' },
] as const;
/** The beginning of the text, before any heading. */
const START = 'start';

/** An article with diagrams: the text at the left, a diagram at the right. The address says what is shown. */
export function SplitArticle({
  article,
  diagrams,
}: {
  article: Article;
  diagrams: readonly Diagram[];
}) {
  const { id } = article;
  const navigate = useNavigate();
  const { key: visit } = useLocation();
  const [params] = useSearchParams();
  const passage = usePagePassage();
  const { left, divider } = useReader();
  const page = useRef<HTMLDivElement>(null);
  const allLayers = useWiki((state) => state.layers);
  const boxNotes = useWiki((state) => state.boxNotes);
  const blocks = useBlocks(article.documentId);
  const sections = useMemo(() => sectionsOf(blocks), [blocks]);
  const [isPinned, setPinned] = useState(false);
  const [isFocused, setFocused] = useState(false);
  /** What the right side shows although the address does not name it. */
  const [shown, setShown] = useState<{ diagramId: Id; layers: Readonly<Record<Id, Id>> }>({
    diagramId: diagrams[0]!.id,
    layers: {},
  });
  /** The section that is being read in the full notes, until the user goes somewhere else. */
  const [read, setRead] = useState<{ visit: string; section: Section } | null>(null);
  const leftScroll = useKeptScroll<HTMLDivElement>(`left ${left}`);
  const rightScroll = useKeptScroll<HTMLDivElement>('right');

  const noteId = params.get('note');
  const isReading = read?.visit === visit;
  const wanted =
    params.get('diagram') ?? (noteId ? boxNotes.get(noteId)?.diagramId : undefined) ?? null;
  const readDiagram = isReading && !isPinned ? read.section.diagramIds[0] : undefined;
  const find = (diagramId: Id | null | undefined) => diagrams.find((one) => one.id === diagramId);
  const diagram = find(readDiagram) ?? find(wanted) ?? find(shown.diagramId) ?? diagrams[0]!;
  const layers = layersOf(allLayers.values(), diagram.id);
  const findLayer = (layerId: Id | null | undefined) => layers.find((one) => one.id === layerId);
  const layer =
    findLayer(params.get('layer')) ?? findLayer(shown.layers[diagram.id]) ?? layers[0] ?? null;
  if (shown.diagramId !== diagram.id || (layer && shown.layers[diagram.id] !== layer.id)) {
    setShown({
      diagramId: diagram.id,
      layers: layer ? { ...shown.layers, [diagram.id]: layer.id } : shown.layers,
    });
  }

  const blockId = passage?.blockId ?? null;
  const right = left === 'outline' && blockId && !wanted && !isPinned ? 'notes' : 'diagram';
  const present = isReading ? read.section.blockId : blockId;

  const go = (place: ArticlePlace) => {
    // The address stays the same when somebody goes to the same section again.
    askAgain('page');
    void navigate(routes.article(id, place));
  };
  const readSection = (section: Id) => {
    if (left === 'notes' || isPinned) {
      useReader.setState({ left: 'notes' });
      setFocused(false);
      go({ blockId: section, diagramId: diagram.id, layerId: layer?.id });
    } else go({ blockId: section });
  };
  const choose = ({ blockId: section, diagramIds }: Section) => {
    const [first] = diagramIds;
    if (isPinned) readSection(section);
    else go({ blockId: section, ...(first && { diagramId: first }) });
  };
  useReadSection(leftScroll.ref, sections, left === 'notes', (section) =>
    setRead({ visit, section }),
  );
  useShortcut(SHORTCUTS.closePanel.keys, () => setFocused(false), { enabled: isFocused });
  useEffect(() => {
    if (isFocused) page.current?.focus();
  }, [isFocused]);

  const leading = left === 'outline' && !isPinned && (
    <Segmented
      label="Right side"
      value={right}
      options={RIGHT}
      onValueChange={(value) =>
        go(value === 'notes' ? { blockId: present ?? START } : { diagramId: diagram.id })
      }
    />
  );
  const focusButton = (
    <IconButton
      icon={isFocused ? Minimize2 : Maximize2}
      label={isFocused ? 'Leave focus' : 'Focus: only this side'}
      onClick={() => setFocused(!isFocused)}
    />
  );
  const leftText = blockId === START || leftScroll.isReturning ? null : passage;
  const rightText = blockId === START || rightScroll.isReturning ? null : passage;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ArticleHeader article={article} />
      <div className="@container flex min-h-0 flex-1 border-t border-line">
        <div
          style={{ width: `${divider}%` }}
          className={cn(
            'flex min-w-0 shrink-0 flex-col',
            noteId && right === 'diagram' && '@max-[980px]:hidden',
          )}
        >
          <div className="flex min-h-11 shrink-0 items-center px-4">
            <Segmented
              label="Left side"
              value={left}
              options={LEFT}
              onValueChange={(value) => useReader.setState({ left: value })}
            />
          </div>
          <div ref={leftScroll.ref} className="min-h-0 flex-1 overflow-y-auto px-4 pb-16">
            <ArticleTitle article={article} />
            {left === 'outline' ? (
              <>
                <Outline articleId={id} sections={sections} presentId={present} onChoose={choose} />
                <Belongings id={id} currentDiagramId={diagram.id} />
                <ArticleMentions id={id} />
              </>
            ) : (
              <WikiText table="articles" id={id} passage={leftText} />
            )}
          </div>
        </div>
        <Divider />
        <div
          ref={page}
          tabIndex={-1}
          className={cn(
            'flex min-h-0 min-w-0 flex-1 flex-col outline-none',
            isFocused && 'fixed inset-0 z-30 bg-bg',
          )}
        >
          {right === 'notes' ? (
            <>
              <div className="flex min-h-11 shrink-0 items-center justify-between px-3">
                {leading}
                {focusButton}
              </div>
              <div ref={rightScroll.ref} className="min-h-0 flex-1 overflow-y-auto px-10 pb-24">
                <div className="mx-auto max-w-(--doc-width)">
                  <WikiText table="articles" id={id} passage={rightText} />
                </div>
              </div>
            </>
          ) : layer ? (
            <DiagramPane
              articleId={id}
              diagram={diagram}
              layer={layer}
              boxId={params.get('box')}
              noteId={noteId}
              sections={sections}
              onGo={go}
              onRead={readSection}
              leading={leading}
              trailing={
                <>
                  <IconButton
                    icon={isPinned ? PinOff : Pin}
                    label={isPinned ? 'Unpin the diagram' : 'Pin: keep this diagram while reading'}
                    aria-pressed={isPinned}
                    className={cn(isPinned && 'bg-accent-soft text-accent')}
                    onClick={() => setPinned(!isPinned)}
                  />
                  {focusButton}
                </>
              }
            />
          ) : (
            <EmptyState title="This diagram has no layers" className="flex-1" />
          )}
        </div>
      </div>
    </div>
  );
}
