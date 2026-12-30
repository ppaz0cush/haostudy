import { ArrowLeft, Maximize2, Minimize2, Pin, PinOff, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useWiki } from '@/data';
import {
  diagramIdsIn,
  layersOf,
  sectionsOf,
  sectionWith,
  type Article,
  type Diagram,
  type Id,
  type Section,
} from '@/domain';
import { askAgain, routes, usePagePassage, type ArticlePlace } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { ArticleHeader, ArticleTitle } from './ArticleHeader';
import { ArticleMentions } from './ArticleMentions';
import { DiagramPane } from './DiagramPane';
import { Divider } from './Divider';
import { Modes } from './Modes';
import { Outline } from './Outline';
import { useKeptScroll } from './use-kept-scroll';
import { useReadSection } from './use-read-section';
import { NOT_LOADED, useBlocks, WikiText } from './wiki-text';
import { toggleOnlySection, useReader } from './wiki-view';

/** The beginning of the text, before any heading. */
const START = 'start';
const FULL = 'fixed inset-0 z-30 bg-bg';

/**
 * An article: the outline, the text and a diagram beside each other, of which at most two are shown. The address says which
 * diagram it is. The text is always there, even when it is hidden, so that what was written can still be undone.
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
  const { left: chosenLayout, divider, onlySection: isAlone } = useReader();
  const layout = isAlone ? 'outline' : chosenLayout;
  const page = useRef<HTMLDivElement>(null);
  const allLayers = useWiki((state) => state.layers);
  const boxNotes = useWiki((state) => state.boxNotes);
  const blocks = useBlocks(article.documentId);
  const sections = useMemo(() => sectionsOf(blocks), [blocks]);
  const { hidden, firstDiagramIds } = useMemo(() => {
    const inText = new Set(diagramIdsIn(blocks));
    const inSections = new Set(sections.flatMap(({ diagramIds }) => diagramIds));
    return {
      hidden: blocks === NOT_LOADED ? [] : diagrams.filter((one) => !inText.has(one.id)),
      firstDiagramIds: [...inText].filter((one) => !inSections.has(one)),
    };
  }, [blocks, sections, diagrams]);
  const [wantsPin, setPinned] = useState(false);
  const isPinned = wantsPin && !isAlone;
  const [isFocused, setFocused] = useState(false);
  /** What was shown last, for a pinned diagram and for the layer to come back to. */
  const [shown, setShown] = useState<{ diagramId: Id | null; layers: Readonly<Record<Id, Id>> }>({
    diagramId: null,
    layers: {},
  });
  /** The section that is being read, until the user goes somewhere else. */
  const [read, setRead] = useState<{ visit: string; section: Section } | null>(null);
  /** The only section that is shown. The same one while he writes, even when its heading is gone for a moment. */
  const [held, setHeld] = useState<{ visit: string; section: Id | undefined } | null>(null);
  const { ref: text, isReturning } = useKeptScroll<HTMLDivElement>(`text ${layout}`);

  const noteId = params.get('note');
  const isReading = read?.visit === visit;
  const wanted =
    params.get('diagram') ?? (noteId ? boxNotes.get(noteId)?.diagramId : undefined) ?? null;
  const find = (diagramId: Id | null | undefined) => diagrams.find((one) => one.id === diagramId);
  const asked = find(wanted) ?? (isPinned ? find(shown.diagramId) : undefined);
  // Beside the text, the diagram follows what is read.
  const readDiagram = isReading && !isPinned ? find(read.section.diagramIds[0]) : undefined;
  const diagram = asked && (readDiagram ?? asked);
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

  const hasOutline = layout === 'outline';
  const hasText = !diagram || !hasOutline;
  const blockId = passage?.blockId ?? null;
  const home = sections.find(({ diagramIds }) => diagram && diagramIds.includes(diagram.id));
  const here = isReading ? read.section.blockId : (blockId ?? (diagram && home?.blockId) ?? null);
  const isLoaded = !article.documentId || blocks !== NOT_LOADED;
  if (isAlone && isLoaded && held?.visit !== visit) {
    setHeld({ visit, section: sectionWith(blocks, sections, here)?.blockId });
  } else if (!isAlone && held) setHeld(null);
  const chosen = isAlone ? held?.section : undefined;

  /** Beside a diagram that was just opened, the text stays where the diagram is. */
  const askedId = asked?.id;
  const besideId =
    !hasOutline && askedId
      ? sections.find(({ diagramIds }) => diagramIds.includes(askedId))?.blockId
      : undefined;
  const target = passage ?? (besideId ? { blockId: besideId, request: 0 } : null);

  const go = (place: ArticlePlace) => {
    // The address stays the same when somebody goes to the same section again.
    askAgain('page');
    void navigate(routes.article(id, place));
  };
  const readSection = (section: Id) => {
    if (diagram && (isPinned || !hasOutline)) {
      useReader.setState({ left: 'notes' });
      setFocused(false);
      go({ blockId: section, diagramId: diagram.id, layerId: layer?.id });
    } else go({ blockId: section });
  };
  const switchAlone = () => {
    toggleOnlySection();
    // The whole text begins where the section was.
    if (isAlone && !diagram && chosen) go({ blockId: chosen });
  };
  const closeDiagram = () => {
    setPinned(false);
    go({ blockId: home?.blockId ?? here ?? START });
  };
  useReadSection(text, sections, hasText && !isAlone, (section) => setRead({ visit, section }));
  useShortcut(SHORTCUTS.onlySection.keys, switchAlone, { inInputs: true });
  useShortcut(SHORTCUTS.closePanel.keys, () => setFocused(false), { enabled: isFocused });
  useEffect(() => {
    if (isFocused) page.current?.focus();
  }, [isFocused]);

  const ownModes = (isAlone || isFocused) && <Modes onSwitchAlone={switchAlone} />;
  const focusButton = (
    <IconButton
      icon={isFocused ? Minimize2 : Maximize2}
      label={isFocused ? 'Leave full page' : 'Full page'}
      onClick={() => setFocused(!isFocused)}
    />
  );
  const first = {
    style: { width: `${divider}%` },
    className: cn('shrink-0', noteId && diagram && '@max-[980px]:hidden'),
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!isAlone && (
        <ArticleHeader
          article={article}
          layout={layout}
          hidden={hidden}
          onLayout={(left) => useReader.setState({ left })}
          onSwitchAlone={switchAlone}
        />
      )}
      <div className={cn('@container flex min-h-0 flex-1', !isAlone && 'border-t border-line')}>
        {hasOutline && (
          <>
            <div
              style={first.style}
              className={cn('min-w-0 overflow-y-auto px-5 pt-4 pb-16', first.className)}
            >
              <ArticleTitle article={article} isAlone={isAlone} />
              <Outline
                article={article}
                sections={sections}
                firstDiagramIds={firstDiagramIds}
                hidden={hidden}
                presentId={chosen ?? here}
                presentDiagramId={diagram?.id ?? null}
                onChoose={readSection}
                onGo={go}
              />
              {!isAlone && <ArticleMentions id={id} />}
            </div>
            <Divider />
          </>
        )}
        <div
          ref={diagram ? undefined : page}
          tabIndex={-1}
          {...(!hasOutline && diagram && { style: first.style })}
          className={cn(
            'relative flex min-h-0 min-w-0 flex-col outline-none',
            hasText ? (diagram ? first.className : 'flex-1') : 'hidden',
            isFocused && !diagram && FULL,
          )}
        >
          {!diagram && (
            <div
              className={cn(
                'z-10 flex items-center justify-end gap-1.5',
                ownModes ? 'min-h-11 shrink-0 px-4' : 'absolute top-2 right-4',
              )}
            >
              {ownModes}
              {focusButton}
            </div>
          )}
          <div
            ref={text}
            className={cn('min-h-0 flex-1 overflow-y-auto pt-4 pb-24', diagram ? 'px-5' : 'px-14')}
          >
            <div className={cn(!diagram && 'mx-auto max-w-(--doc-width)')}>
              {!hasOutline && <ArticleTitle article={article} isAlone={false} />}
              <WikiText
                table="articles"
                id={id}
                passage={blockId === START || isReturning ? null : target}
                onlySection={chosen ?? null}
              />
            </div>
          </div>
        </div>
        {diagram && (
          <>
            {!hasOutline && <Divider />}
            <div
              ref={page}
              tabIndex={-1}
              className={cn('flex min-h-0 min-w-0 flex-1 flex-col outline-none', isFocused && FULL)}
            >
              {layer ? (
                <DiagramPane
                  articleId={id}
                  diagram={diagram}
                  layer={layer}
                  boxId={params.get('box')}
                  noteId={noteId}
                  sections={sections}
                  onGo={go}
                  onRead={readSection}
                  leading={
                    hasOutline && (
                      <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={closeDiagram}>
                        Notes
                      </Button>
                    )
                  }
                  trailing={
                    <>
                      {!isAlone && (
                        <IconButton
                          icon={isPinned ? PinOff : Pin}
                          label={
                            isPinned ? 'Unpin the diagram' : 'Pin: keep this diagram while reading'
                          }
                          aria-pressed={isPinned}
                          className={cn(isPinned && 'bg-accent-soft text-accent')}
                          onClick={() => setPinned(!isPinned)}
                        />
                      )}
                      {ownModes}
                      {focusButton}
                      {!hasOutline && (
                        <IconButton icon={X} label="Close diagram" onClick={closeDiagram} />
                      )}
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
  );
}
