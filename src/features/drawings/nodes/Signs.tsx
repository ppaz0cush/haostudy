import './signs.css';
import { useEffect, useRef } from 'react';
import { onOneLine, type Id } from '@/domain';
import { openConcept, openTab, routes } from '@/navigation';
import { PAGE_COLORS, type Colors } from '../colors';

/** Whoever only passes with the mouse does not want to read. */
const HOVER = 140;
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
  /** After its page was opened beside the drawing. */
  onOpened?: () => void;
}

/**
 * ↗ for what is a concept, ● for what has a note: the same in all kinds of drawings, on the canvas and in pictures. A part of an SVG, and never a color or a border of what they
 * stand on, because those belong to the user.
 */
export function Signs({
  x,
  y,
  name,
  note,
  conceptId,
  colors = PAGE_COLORS,
  onNote,
  onOpened,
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
          {...(onNote && {
            role: 'button',
            'aria-label': `Open the page of ${label}`,
            className: 'drawing-sign nodrag nopan',
            onClick: (event) => {
              event.stopPropagation();
              if (event.ctrlKey || event.metaKey) return openTab(routes.concept(conceptId));
              openConcept(conceptId);
              onOpened?.();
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
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <g
      transform={`translate(${x},${y})`}
      {...(onNote && {
        role: 'button',
        'aria-label': `Note on ${label}`,
        className: 'drawing-sign nodrag nopan',
        onPointerEnter: ({ currentTarget }) => {
          clearTimeout(timer.current);
          timer.current = window.setTimeout(() => onNote(currentTarget, false), HOVER);
        },
        onPointerLeave: () => clearTimeout(timer.current),
        onClick: (event) => {
          event.stopPropagation();
          clearTimeout(timer.current);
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

/** At the upper right corner of an element of the page that is `relative`. */
export const CornerSigns = (props: Omit<SignsProps, 'x' | 'y'>) =>
  (props.note || props.conceptId) && (
    <svg className="pointer-events-none absolute top-0 left-full z-10 size-px overflow-visible">
      <Signs x={4} y={0} {...props} />
    </svg>
  );
