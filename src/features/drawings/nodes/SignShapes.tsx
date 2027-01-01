import './signs.css';
import { onOneLine, type Id } from '@/domain';
import { PAGE_COLORS, type Colors } from '../colors';

const RADIUS = 8;
const STEP = 2 * RADIUS + 2;
const ARROW = 'M-2.8,2.8 L2.8,-2.8 M-1.8,-2.8 H2.8 V1.8';

/** Shows the note of something. `isWriting` opens it with the cursor in it. */
export type ShowNote = (anchor: Element, isWriting: boolean) => void;

export interface SignsProps {
  /** Where they end at the right, and the middle of them. */
  x: number;
  y: number;
  /** What they stand on, for screen readers. */
  name: string;
  note: string | undefined;
  conceptId: Id | null;
  colors?: Colors;
  /** Left out in a picture that is stored, where nobody can do anything: the note is a hint of the browser there. */
  onNote?: ShowNote;
  /** A click on ↗. Left out where nobody can open anything. */
  onOpen?: OpenConcept | undefined;
}

export type OpenConcept = (id: Id, event: Pick<MouseEvent, 'ctrlKey' | 'metaKey'>) => void;

/**
 * Without the app around them, as on the page for strangers. ↗ for what is a concept, ● for what has a note: the same in all kinds of drawings, on the canvas and in pictures. A part of an SVG, and never a color or a border of what they
 * stand on, because those belong to the user.
 */
export function SignShapes({
  x,
  y,
  name,
  note,
  conceptId,
  colors = PAGE_COLORS,
  onNote,
  onOpen,
}: SignsProps) {
  const label = onOneLine(name).slice(0, 80) || 'this';
  return (
    <>
      {note && (
        <NoteSign
          x={x - RADIUS - (conceptId ? STEP : 0)}
          y={y}
          {...{ label, note, colors, onNote }}
        />
      )}
      {conceptId && (
        <g
          transform={`translate(${x - RADIUS},${y})`}
          {...(onOpen && {
            role: 'button',
            'aria-label': `Open the page of ${label}`,
            className: 'drawing-sign nodrag nopan',
            onClick: (event) => {
              event.stopPropagation();
              onOpen(conceptId, event);
            },
            onDoubleClick: (event) => event.stopPropagation(),
          })}
        >
          <circle r={RADIUS - 0.5} style={{ fill: colors.raised, stroke: colors.line }} />
          <path
            d={ARROW}
            fill="none"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ stroke: colors.muted }}
          />
        </g>
      )}
    </>
  );
}

function NoteSign({
  x,
  y,
  label,
  note,
  colors,
  onNote,
}: {
  x: number;
  y: number;
  label: string;
  note: string;
  colors: Colors;
  onNote: ShowNote | undefined;
}) {
  return (
    <g
      transform={`translate(${x},${y})`}
      {...(onNote && {
        role: 'button',
        'aria-label': `Note on ${label}`,
        className: 'drawing-sign nodrag nopan',
        onPointerEnter: ({ currentTarget }) => onNote(currentTarget, false),
        onClick: (event) => {
          event.stopPropagation();
          onNote(event.currentTarget, true);
        },
        onDoubleClick: (event) => event.stopPropagation(),
      })}
    >
      {!onNote && <title>{note}</title>}
      <circle r={RADIUS - 0.5} style={{ fill: colors.raised, stroke: colors.line }} />
      <circle r={3} style={{ fill: colors.muted }} />
    </g>
  );
}
