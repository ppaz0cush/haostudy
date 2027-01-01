import { useState, type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

/** Which column and row each card has. Free places leave room for the arrows. */
const PLACES = {
  Workspace: [0, 0],
  Folder: [1, 0],
  'Table view': [2, 0],
  Practice: [3, 0],
  Topic: [0, 1],
  Concept: [1, 1],
  Page: [3, 1],
  Field: [0, 2],
  Note: [2, 2],
  Block: [3, 2],
  Line: [0, 3],
  Node: [1, 3],
  Drawing: [3, 3],
} as const satisfies Record<string, readonly [column: number, row: number]>;

type WordName = keyof typeof PLACES;

export interface Word {
  name: WordName;
  example: string;
  means: ReactNode;
  /** An arrow to each of these, with what it says. */
  leadsTo: Readonly<Partial<Record<WordName, string>>>;
}

/** One can go around in it for as long as one likes, because a graph can be inside of a graph. */
const CIRCLE: readonly WordName[] = ['Concept', 'Page', 'Block', 'Drawing', 'Node'];
const isInCircle = (from: WordName, to: WordName): boolean => {
  const index = CIRCLE.indexOf(from);
  return index >= 0 && CIRCLE[(index + 1) % CIRCLE.length] === to;
};

/** Across in percent, because the page is not always equally wide, and down in pixels. The texts keep their size. */
const LEFT = [0, 32, 56.5, 81] as const;
const WIDTH = 19;
const STEP = 96;
const HEIGHT = 46;

/** From side to side in the same row, else from top to bottom. */
function arrowBetween(from: WordName, to: WordName) {
  const [fromColumn, fromRow] = PLACES[from];
  const [toColumn, toRow] = PLACES[to];
  const across = Math.sign(toColumn - fromColumn);
  const rows = Math.abs(toRow - fromRow);
  if (rows === 0) {
    const y = fromRow * STEP + HEIGHT / 2;
    return {
      x1: LEFT[fromColumn] + (across > 0 ? WIDTH : 0),
      x2: LEFT[toColumn] + (across > 0 ? 0 : WIDTH),
      y1: y,
      y2: y,
    };
  }
  const isDown = toRow > fromRow;
  // Towards the other card. What comes from further away ends closer to the middle, so that two arrows never meet.
  const aside = across * WIDTH * 0.4;
  return {
    x1: LEFT[fromColumn] + WIDTH / 2 + aside,
    x2: LEFT[toColumn] + WIDTH / 2 - aside / rows,
    y1: fromRow * STEP + (isDown ? HEIGHT : 0),
    y2: toRow * STEP + (isDown ? 0 : HEIGHT),
  };
}

/** The words of the app as cards, and how they belong together. A click on one shows only what belongs to it. */
export function WordsPicture({ words }: { words: readonly Word[] }) {
  const [chosen, setChosen] = useState<WordName | null>(null);
  const present = new Set(words.map(({ name }) => name));
  const arrows = words.flatMap(({ name: from, leadsTo }) =>
    (Object.entries(leadsTo) as [WordName, string][])
      .filter(([to]) => present.has(to))
      .map(([to, label]) => ({ from, to, label })),
  );
  const near = new Set(
    arrows.flatMap(({ from, to }) => (from === chosen || to === chosen ? [from, to] : [])),
  );
  const isFar = (name: WordName) => chosen !== null && chosen !== name && !near.has(name);
  return (
    <div className="@container text-base">
      <div className="relative mb-4" style={{ height: 3 * STEP + HEIGHT }}>
        <svg aria-hidden className="absolute inset-0 size-full">
          <defs>
            {['stroke-fg-faint', 'stroke-accent'].map((color) => (
              <marker
                key={color}
                id={`how-${color}`}
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="8"
                markerHeight="8"
                markerUnits="userSpaceOnUse"
                orient="auto"
              >
                <path
                  d="M0 0 10 5 0 10z"
                  className={color === 'stroke-accent' ? 'fill-accent' : 'fill-fg-faint'}
                />
              </marker>
            ))}
          </defs>
          {arrows.map(({ from, to, label }) => {
            const { x1, x2, y1, y2 } = arrowBetween(from, to);
            const color = isInCircle(from, to) ? 'stroke-accent' : 'stroke-fg-faint';
            return (
              <g
                key={`${from} ${to}`}
                className={cn(chosen && from !== chosen && to !== chosen && 'opacity-20')}
              >
                <line
                  x1={`${x1}%`}
                  x2={`${x2}%`}
                  y1={y1}
                  y2={y2}
                  strokeWidth={1.5}
                  markerEnd={`url(#how-${color})`}
                  className={color}
                />
                {label && (
                  <text
                    x={`${(x1 + x2) / 2}%`}
                    // Above a level arrow, and on any other.
                    y={(y1 + y2) / 2 + (y1 === y2 ? -5 : 4)}
                    textAnchor="middle"
                    paintOrder="stroke"
                    strokeWidth={5}
                    className="fill-fg-muted stroke-bg text-2xs"
                  >
                    {label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {words.map(({ name, example }) => {
          const [column, row] = PLACES[name];
          return (
            <button
              key={name}
              type="button"
              aria-pressed={name === chosen}
              onClick={() => setChosen(name === chosen ? null : name)}
              style={{
                left: `${LEFT[column]}%`,
                top: row * STEP,
                width: `${WIDTH}%`,
                height: HEIGHT,
              }}
              className={cn(
                'absolute flex flex-col items-center justify-center rounded-md border px-1 text-center',
                name === 'Concept'
                  ? 'border-accent bg-accent-soft'
                  : 'border-line-strong bg-raised hover:border-accent',
                name === chosen && 'border-accent ring-1 ring-accent',
                isFar(name) && 'opacity-30',
              )}
            >
              <span className="leading-tight font-semibold">{name}</span>
              <span className="max-w-full truncate text-2xs text-fg-muted">{example}</span>
            </button>
          );
        })}
      </div>
      <dl className="gap-6 @xl:columns-2">
        {words.map(({ name, means }) => (
          <div
            key={name}
            className={cn(
              'break-inside-avoid rounded-md px-2 py-1',
              name === chosen && 'bg-accent-soft',
              isFar(name) && 'opacity-50',
            )}
          >
            <dt className="inline font-semibold">{name}: </dt>
            <dd className="inline text-fg-muted">{means}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
