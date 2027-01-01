import { ArrowLeft, Maximize2, Minimize2, Pin, PinOff, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { createDocument } from '@/data';
import {
  isEmptyDocument,
  placeInDiagram,
  sectionsOf,
  sectionWith,
  visibleDiagrams,
  type Id,
  type Section,
} from '@/domain';
import type { TextPlace } from '@/features/documents';
import { askAgain, usePagePassage, type PassageTarget } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { EmptyState } from '@/shared/ui/feedback';
import { DiagramPane } from './DiagramPane';
import { Divider } from './Divider';
import { Modes } from './Modes';
import { Outline } from './Outline';
import { setEditing, toggleOnlySection, useIsEditing, useReader } from './reading-view';
import { layerAt, NOT_LOADED, useTextAccess, type Go, type TextAccess } from './text-access';
import { useKeptScroll } from './use-kept-scroll';
import { useReadSection } from './use-read-section';

const LAYOUTS = [
  { value: 'outline', label: 'Outline' },
  { value: 'notes', label: 'Full notes' },
] as const;

/** The beginning of the text, before any heading. */
const START = 'start';
const FULL = 'fixed inset-0 z-30 bg-bg';

/** What the page tells the editor of its text. */
export interface ReadingText {
  passage: PassageTarget | null;
  /** The heading of the only section that is shown. */
  onlySection: Id | null;
  isReadOnly: boolean;
  onOpenDiagram: (blockId: Id) => void;
}

interface ReadingPageProps {
  /** Whose text it is. Give the page a `key` with it. */
  place: TextPlace;
  /** Gets the choices for how to read, for the bar at the top. */
  renderHeader: (choices: ReactNode) => ReactNode;
  /** The title. When nothing should be around the chosen section, it is all that is left. */
  renderHeading: (isAlone: boolean) => ReactNode;
  /** Beside the whole text, or above and below the outline. */
  properties?: ReactNode;
  related?: ReactNode;
  renderText: (text: ReadingText) => ReactNode;
  /** Below the text, in the same column. Not while only one section is shown. */
  below?: ReactNode;
  /** The outline has written the first heading of a text that did not exist. */
  onCreate: (documentId: Id) => void;
}

/**
 * A text on a page of its own: the outline, the text and a diagram beside each other, of which at most two are shown. The address says which passage or diagram it is.
 * The text is always there, even when it is hidden, so that what was written can still be undone.
 */
export function ReadingPage({
  place,
  renderHeader,
  renderHeading,
  properties,
  related,
  renderText,
  below,
  onCreate,
}: ReadingPageProps) {
  const navigate = useNavigate();
  const { key: visit } = useLocation();
  const [params] = useSearchParams();
  const passage = usePagePassage();
  const access = useTextAccess(place);
  const { blocks, addressOf } = access;
  const text: TextAccess = {
    ...access,
    change:
      access.change ??
      ((_label, edit) =>
        onCreate(createDocument(place.ownerId, [...edit(NOT_LOADED)], NOT_LOADED))),
  };
  const isEditing = useIsEditing();
  const { left: chosenLayout, divider, onlySection: isAlone } = useReader();
  const layout = isAlone ? 'outline' : chosenLayout;
  const page = useRef<HTMLDivElement>(null);
  const sections = useMemo(() => sectionsOf(blocks), [blocks]);
  const diagrams = useMemo(() => visibleDiagrams(blocks), [blocks]);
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
  const { ref: area, isReturning } = useKeptScroll<HTMLDivElement>(`text ${layout}`);

  const blockId = passage?.blockId ?? null;
  const isReading = read?.visit === visit;
  const found = useMemo(
    () => (blockId === null ? null : placeInDiagram(blocks, blockId)),
    [blocks, blockId],
  );
  const find = (diagramId: Id | null | undefined) => diagrams.find((one) => one.id === diagramId);
  /** The layer of a diagram that stays while another part of the text is read. */
  const besideId = params.get('beside');
  const beside = found || !besideId ? null : placeInDiagram(blocks, besideId);
  const asked = (found ?? beside)?.diagram ?? (isPinned ? find(shown.diagramId) : undefined);
  // Beside the text, the diagram follows what is read.
  const readDiagram = isReading && !isPinned ? find(read.section.diagramIds[0]) : undefined;
  const diagram = asked && (readDiagram ?? asked);
  const note = found && diagram && found.diagram.id === diagram.id ? found.note : undefined;
  const layer = diagram
    ? (layerAt(diagram, blockId) ??
      layerAt(diagram, besideId) ??
      layerAt(diagram, shown.layers[diagram.id]) ??
      diagram.layers[0] ??
      null)
    : null;
  if (
    diagram &&
    (shown.diagramId !== diagram.id || (layer && shown.layers[diagram.id] !== layer.blockId))
  ) {
    setShown({
      diagramId: diagram.id,
      layers: layer ? { ...shown.layers, [diagram.id]: layer.blockId } : shown.layers,
    });
  }

  const hasOutline = layout === 'outline';
  const hasText = !diagram || !hasOutline;
  const homeOf = (id: Id | undefined) =>
    sections.find(({ diagramIds }) => id !== undefined && diagramIds.includes(id))?.blockId;
  const home = homeOf(diagram?.id);
  const here = isReading ? read.section.blockId : ((found ? home : (blockId ?? home)) ?? null);
  if (isAlone && access.isLoaded && held?.visit !== visit) {
    setHeld({ visit, section: sectionWith(blocks, sections, here)?.blockId });
  } else if (!isAlone && held) setHeld(null);
  const chosen = isAlone ? held?.section : undefined;

  /** Beside a diagram that was just opened, the text stays where the diagram is. */
  const textId = hasOutline ? undefined : (homeOf(found?.diagram.id) ?? found?.diagram.id);
  const target = found ? (textId ? { blockId: textId, request: 0 } : null) : passage;

  const go: Go = (next, view) => {
    if (!addressOf) return;
    // The address stays the same when somebody goes to the same section again.
    askAgain('page');
    void navigate(addressOf(next, view));
  };
  const readSection = (section: Id) => {
    if (!diagram || !(isPinned || !hasOutline)) return go(section);
    // It stays, beside the text instead of the outline.
    useReader.setState({ left: 'notes' });
    setFocused(false);
    go(section, { besideId: layer?.blockId });
  };
  const switchAlone = () => {
    toggleOnlySection();
    // The whole text begins where the section was.
    if (isAlone && !diagram && chosen) go(chosen);
  };
  const closeDiagram = () => {
    setPinned(false);
    go(home ?? here ?? START);
  };
  useReadSection(area, sections, hasText && !isAlone, (section) => setRead({ visit, section }));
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
    className: cn('shrink-0', note && diagram && '@max-[980px]:hidden'),
  };
  const isEmpty = access.isLoaded && isEmptyDocument(blocks);
  const hasAside = !hasOutline && !diagram && !isFocused && Boolean(properties ?? related);
  const written =
    isEmpty && !isEditing ? (
      <p className="py-1 text-fg-faint">
        Nothing is written here yet.{' '}
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-accent hover:underline"
        >
          Write something
        </button>
      </p>
    ) : (
      renderText({
        passage: blockId === START || isReturning ? null : target,
        onlySection: chosen ?? null,
        isReadOnly: !isEditing,
        onOpenDiagram: (id) => go(id),
      })
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {!isAlone &&
        renderHeader(
          <>
            <Segmented
              label="Layout"
              value={layout}
              options={LAYOUTS}
              onValueChange={(left) => useReader.setState({ left })}
            />
            <Modes onSwitchAlone={switchAlone} />
          </>,
        )}
      <div className={cn('@container flex min-h-0 flex-1', !isAlone && 'border-t border-line')}>
        {hasOutline && (
          <>
            <div
              style={first.style}
              className={cn('min-w-0 overflow-y-auto px-5 pt-4 pb-16', first.className)}
            >
              {renderHeading(isAlone)}
              {!isAlone && properties && <div className="mt-3">{properties}</div>}
              <div className="mt-3">
                <Outline
                  text={text}
                  isEditing={isEditing && access.isLoaded}
                  sections={sections}
                  diagrams={diagrams}
                  presentId={chosen ?? here}
                  presentDiagramId={diagram?.id ?? null}
                  onChoose={readSection}
                  onGo={go}
                />
              </div>
              {!isAlone && related}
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
            ref={area}
            className={cn(
              '@container min-h-0 flex-1 overflow-y-auto',
              diagram ? 'px-5' : 'px-14 @max-4xl:px-6',
            )}
          >
            <div className="flex gap-10 pb-24 @max-4xl:flex-col @max-4xl:gap-6">
              <article
                className={cn('w-full min-w-0 pt-4', !diagram && 'mx-auto max-w-(--doc-width)')}
              >
                {!hasOutline && <div className="mb-4">{renderHeading(false)}</div>}
                {written}
                {!isAlone && below}
              </article>
              {hasAside && (
                <aside className="w-80 shrink-0 pt-10 @max-4xl:w-full">
                  {properties}
                  {related}
                </aside>
              )}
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
                  text={text}
                  diagram={diagram}
                  layer={layer}
                  note={note}
                  boxId={params.get('box')}
                  onGo={go}
                  onRead={readSection}
                  onLeave={() => go(home ?? START)}
                  onDrawn={() => place.onEdited?.()}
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
