import { Maximize2, Minimize2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { createDocument } from '@/data';
import { isEmptyDocument, sectionsOf, sectionWith, type Id, type Section } from '@/domain';
import type { TextPlace } from '@/features/documents';
import { askAgain, usePagePassage, type PassageTarget } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { Divider } from './Divider';
import { Modes } from './Modes';
import { Outline } from './Outline';
import { setEditing, toggleOnlySection, useIsEditing, useReader } from './reading-view';
import { NOT_LOADED, useTextAccess, type TextAccess } from './text-access';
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

/** A text on a page of its own, with its outline beside it if the user wants that. The address says which passage it is. */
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
  const [isFocused, setFocused] = useState(false);
  /** The section that is being read, until the user goes somewhere else. */
  const [read, setRead] = useState<{ visit: string; section: Section } | null>(null);
  /** The only section that is shown. The same one while he writes, even when its heading is gone for a moment. */
  const [held, setHeld] = useState<{ visit: string; section: Id | undefined } | null>(null);
  const { ref: area, isReturning } = useKeptScroll<HTMLDivElement>(`text ${layout}`);

  const blockId = passage?.blockId ?? null;
  const here = read?.visit === visit ? read.section.blockId : blockId;
  if (isAlone && access.isLoaded && held?.visit !== visit) {
    setHeld({ visit, section: sectionWith(blocks, sections, here)?.blockId });
  } else if (!isAlone && held) setHeld(null);
  const chosen = isAlone ? held?.section : undefined;
  const hasOutline = layout === 'outline';

  const go = (next: Id) => {
    // The address stays the same when somebody goes to the same section again.
    askAgain('page');
    void navigate(addressOf(next));
  };
  const switchAlone = () => {
    toggleOnlySection();
    // The whole text begins where the section was.
    if (isAlone && chosen) go(chosen);
  };
  useReadSection(area, sections, !isAlone, (section) => setRead({ visit, section }));
  useShortcut(SHORTCUTS.onlySection.keys, switchAlone, { inInputs: true });
  useShortcut(SHORTCUTS.closePanel.keys, () => setFocused(false), { enabled: isFocused });
  useEffect(() => {
    if (isFocused) page.current?.focus();
  }, [isFocused]);

  const ownModes = (isAlone || isFocused) && <Modes onSwitchAlone={switchAlone} />;
  const isEmpty = access.isLoaded && isEmptyDocument(blocks);
  const hasAside = !hasOutline && !isFocused && Boolean(properties ?? related);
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
        passage: blockId === START || isReturning ? null : passage,
        onlySection: chosen ?? null,
        isReadOnly: !isEditing,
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
              style={{ width: `${divider}%` }}
              className="min-w-0 shrink-0 overflow-y-auto px-5 pt-4 pb-16"
            >
              {renderHeading(isAlone)}
              {!isAlone && properties && <div className="mt-3">{properties}</div>}
              <div className="mt-3">
                <Outline
                  text={text}
                  isEditing={isEditing && access.isLoaded}
                  sections={sections}
                  presentId={chosen ?? here}
                  onChoose={go}
                />
              </div>
              {!isAlone && related}
            </div>
            <Divider />
          </>
        )}
        <div
          ref={page}
          tabIndex={-1}
          className={cn(
            'relative flex min-h-0 min-w-0 flex-1 flex-col outline-none',
            isFocused && FULL,
          )}
        >
          <div
            className={cn(
              'z-10 flex items-center justify-end gap-1.5',
              ownModes ? 'min-h-11 shrink-0 px-4' : 'absolute top-2 right-4',
            )}
          >
            {ownModes}
            <IconButton
              icon={isFocused ? Minimize2 : Maximize2}
              label={isFocused ? 'Leave full page' : 'Full page'}
              onClick={() => setFocused(!isFocused)}
            />
          </div>
          <div ref={area} className="@container min-h-0 flex-1 overflow-y-auto px-14 @max-4xl:px-6">
            <div className="flex gap-10 pb-24 @max-4xl:flex-col @max-4xl:gap-6">
              <article className="mx-auto w-full max-w-(--doc-width) min-w-0 pt-4">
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
      </div>
    </div>
  );
}
