import { ArrowLeft, Maximize2, Minimize2, Pin, PinOff } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useWiki } from '@/data';
import {
  layersOf,
  sectionsOf,
  sectionWith,
  type Article,
  type Diagram,
  type Id,
  type Section,
} from '@/domain';
import { OutlinePlace, OutlineProvider } from '@/features/documents';
import { askAgain, routes, usePagePassage, type ArticlePlace } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { EmptyState } from '@/shared/ui/feedback';
import { ArticleHeader, ArticleTitle } from './ArticleHeader';
import { ArticleMentions } from './ArticleMentions';
import { DiagramPane } from './DiagramPane';
import { Divider } from './Divider';
import { ShowAllButton } from './OnlySection';
import { Diagrams, Outline } from './Outline';
import { useKeptScroll } from './use-kept-scroll';
import { useReadSection } from './use-read-section';
import { NOT_LOADED, useBlocks, WikiText } from './wiki-text';
import { toggleOnlySection, useReader } from './wiki-view';

const LEFT = [
  { value: 'outline', label: 'Outline' },
  { value: 'notes', label: 'Full notes' },
] as const;
/** The beginning of the text, before any heading. */
const START = 'start';

/**
 * An article: its text has the whole page, or the headings at the left and at the right the text or a diagram. The address says what is shown.
 * Both are one component, so that with the first diagram the editor stays, with everything that can be undone.
 */
export function ArticleView({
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
  const { left: chosenLeft, divider, onlySection: isAlone } = useReader();
  const isSplit = diagrams.length > 0 || isAlone;
  /** Whoever adds the first diagram goes on writing. */
  const [keepsText, setKeepsText] = useState(!isSplit);
  if (!isSplit && !keepsText) setKeepsText(true);
  const left = isAlone ? 'outline' : keepsText ? 'notes' : chosenLeft;
  const showLeft = (value: typeof chosenLeft) => {
    setKeepsText(false);
    useReader.setState({ left: value });
  };
  const page = useRef<HTMLDivElement>(null);
  const allLayers = useWiki((state) => state.layers);
  const boxNotes = useWiki((state) => state.boxNotes);
  const blocks = useBlocks(article.documentId);
  const sections = useMemo(() => sectionsOf(blocks), [blocks]);
  const [wantsPin, setPinned] = useState(false);
  const isPinned = wantsPin && !isAlone;
  const [isFocused, setFocused] = useState(false);
  /** What the right side shows although the address does not name it. */
  const [shown, setShown] = useState<{ diagramId: Id | null; layers: Readonly<Record<Id, Id>> }>({
    diagramId: null,
    layers: {},
  });
  /** The section that is being read in the full notes, until the user goes somewhere else. */
  const [read, setRead] = useState<{ visit: string; section: Section } | null>(null);
  /** The only section that is shown. The same one while he writes, even when its heading is gone for a moment. */
  const [held, setHeld] = useState<{ visit: string; section: Id | undefined } | null>(null);
  const { ref: leftRef, isReturning: isLeftReturning } = useKeptScroll<HTMLDivElement>(
    `left ${left}`,
  );
  const { ref: rightRef, isReturning: isRightReturning } = useKeptScroll<HTMLDivElement>('right');

  const noteId = params.get('note');
  const isReading = read?.visit === visit;
  const wanted =
    params.get('diagram') ?? (noteId ? boxNotes.get(noteId)?.diagramId : undefined) ?? null;
  const readDiagram = isReading && !isPinned ? read.section.diagramIds[0] : undefined;
  const find = (diagramId: Id | null | undefined) => diagrams.find((one) => one.id === diagramId);
  const diagram = find(readDiagram) ?? find(wanted) ?? find(shown.diagramId) ?? diagrams[0];
  const layers = diagram ? layersOf(allLayers.values(), diagram.id) : [];
  const findLayer = (layerId: Id | null | undefined) => layers.find((one) => one.id === layerId);
  const layer =
    findLayer(params.get('layer')) ??
    findLayer(diagram && shown.layers[diagram.id]) ??
    layers[0] ??
    null;
  if (
    diagram &&
    (shown.diagramId !== diagram.id || (layer && shown.layers[diagram.id] !== layer.id))
  ) {
    setShown({
      diagramId: diagram.id,
      layers: layer ? { ...shown.layers, [diagram.id]: layer.id } : shown.layers,
    });
  }

  const blockId = passage?.blockId ?? null;
  const right = left === 'outline' && !wanted && !isPinned ? 'notes' : 'diagram';
  const home = sections.find(({ diagramIds }) => diagram && diagramIds.includes(diagram.id));
  const here = isReading ? read.section.blockId : (blockId ?? (wanted && home?.blockId) ?? null);
  const isLoaded = !article.documentId || blocks !== NOT_LOADED;
  if (isAlone && isLoaded && held?.visit !== visit) {
    setHeld({ visit, section: sectionWith(blocks, sections, here)?.blockId });
  } else if (!isAlone && held) setHeld(null);
  const chosen = isAlone ? held?.section : undefined;
  const present = chosen ?? here;

  const go = (place: ArticlePlace) => {
    // The address stays the same when somebody goes to the same section again.
    askAgain('page');
    void navigate(routes.article(id, place));
  };
  const readSection = (section: Id) => {
    if (left === 'notes' || isPinned) {
      showLeft('notes');
      setFocused(false);
      go({ blockId: section, diagramId: diagram?.id, layerId: layer?.id });
    } else go({ blockId: section });
  };
  const switchAlone = () => {
    toggleOnlySection();
    // The whole text begins where the section was.
    if (isAlone && right === 'notes' && chosen) go({ blockId: chosen });
  };
  const tellRead = (section: Section) => setRead({ visit, section });
  useReadSection(leftRef, sections, left === 'notes', tellRead);
  useReadSection(rightRef, sections, isSplit && right === 'notes' && !isAlone, tellRead);
  useShortcut(SHORTCUTS.onlySection.keys, switchAlone, { inInputs: true });
  useShortcut(SHORTCUTS.closePanel.keys, () => setFocused(false), { enabled: isFocused });
  useEffect(() => {
    if (isFocused) page.current?.focus();
  }, [isFocused]);

  const leading = left === 'outline' && !isPinned && (
    <Button
      size="sm"
      variant="ghost"
      icon={ArrowLeft}
      onClick={() => {
        go({ blockId: home?.blockId ?? START });
      }}
    >
      Notes
    </Button>
  );
  const focusButton = (
    <IconButton
      icon={isFocused ? Minimize2 : Maximize2}
      label={isFocused ? 'Leave focus' : 'Focus: only this side'}
      onClick={() => setFocused(!isFocused)}
    />
  );
  const leftText = blockId === START || isLeftReturning ? null : passage;
  const rightText = blockId === START || isRightReturning ? null : passage;

  return (
    <OutlineProvider>
      <div className="flex min-h-0 flex-1 flex-col">
        {!isAlone && <ArticleHeader article={article} />}
        <div
          className={cn(
            '@container flex min-h-0 flex-1',
            isSplit && !isAlone && 'border-t border-line',
          )}
        >
          <div
            style={{ width: isSplit ? `${divider}%` : '100%' }}
            className={cn(
              'flex min-w-0 shrink-0 flex-col',
              isSplit && noteId && right === 'diagram' && '@max-[980px]:hidden',
            )}
          >
            {isSplit && !isAlone && (
              <div className="flex min-h-11 shrink-0 items-center px-4">
                <Segmented label="Left side" value={left} options={LEFT} onValueChange={showLeft} />
              </div>
            )}
            <div
              key="text"
              ref={leftRef}
              className={cn(
                'min-h-0 flex-1 overflow-y-auto',
                isSplit && 'px-4 pb-16',
                isAlone && 'pt-3',
              )}
            >
              <div
                className={cn(
                  !isSplit &&
                    'flex gap-10 px-14 pb-24 @max-4xl:flex-col @max-4xl:gap-6 @max-4xl:px-6',
                )}
              >
                <article
                  className={cn(!isSplit && 'mx-auto w-full max-w-(--doc-width) min-w-0 pt-3')}
                >
                  <ArticleTitle article={article} isAlone={isAlone} />
                  {left === 'outline' ? (
                    <>
                      <Outline
                        articleId={id}
                        sections={sections}
                        presentId={present}
                        onChoose={(section) => readSection(section.blockId)}
                      />
                      {!isAlone && (
                        <>
                          <Diagrams
                            id={id}
                            currentDiagramId={right === 'diagram' ? diagram?.id : undefined}
                          />
                          <ArticleMentions id={id} />
                        </>
                      )}
                    </>
                  ) : (
                    <WikiText table="articles" id={id} passage={leftText} />
                  )}
                </article>
                {!isSplit && (
                  <aside className="w-72 shrink-0 @max-4xl:w-full">
                    <OutlinePlace />
                    <Diagrams id={id} />
                    <ArticleMentions id={id} />
                  </aside>
                )}
              </div>
            </div>
          </div>
          {isSplit && (
            <>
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
                    <div className="flex min-h-11 shrink-0 items-center justify-end gap-1 px-3">
                      {isAlone && <ShowAllButton onLeave={switchAlone} />}
                      {focusButton}
                    </div>
                    <div ref={rightRef} className="min-h-0 flex-1 overflow-y-auto px-10 pb-24">
                      <div className="mx-auto max-w-(--doc-width)">
                        <WikiText
                          table="articles"
                          id={id}
                          passage={rightText}
                          onlySection={chosen ?? null}
                        />
                      </div>
                    </div>
                  </>
                ) : diagram && layer ? (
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
                        {isAlone ? (
                          <ShowAllButton onLeave={switchAlone} />
                        ) : (
                          <IconButton
                            icon={isPinned ? PinOff : Pin}
                            label={
                              isPinned
                                ? 'Unpin the diagram'
                                : 'Pin: keep this diagram while reading'
                            }
                            aria-pressed={isPinned}
                            className={cn(isPinned && 'bg-accent-soft text-accent')}
                            onClick={() => setPinned(!isPinned)}
                          />
                        )}
                        {focusButton}
                      </>
                    }
                  />
                ) : (
                  <EmptyState title="This diagram has no layers" className="flex-1" />
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </OutlineProvider>
  );
}
