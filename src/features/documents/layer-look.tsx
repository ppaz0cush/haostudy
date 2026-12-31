import type { Diagram, Id } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

/** Which layer of a diagram is shown within a text, and which diagrams are only a line. */
export const useFigures = createPersistedStore<{
  layers: Readonly<Record<Id, Id>>;
  folded: readonly Id[];
}>('diagram-figures', {
  layers: z.record(z.string(), z.string()).catch({}),
  folded: z.array(z.string()).catch([]),
});

export const layerTab = (isCurrent: boolean): string =>
  cn(
    'flex h-7 shrink-0 items-center rounded-md border',
    isCurrent
      ? 'border-accent-solid bg-accent-soft font-medium text-fg'
      : 'border-line text-fg-muted hover:bg-hover hover:text-fg',
  );

/** The place of a layer, so that one can speak of “layer 2”. */
export function LayerNumber({ index, isCurrent }: { index: number; isCurrent: boolean }) {
  return (
    <span
      className={cn(
        'mr-1.5 inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded px-1 text-xs tabular-nums',
        isCurrent ? 'bg-accent-solid text-white' : 'bg-active text-fg-muted',
      )}
    >
      {index + 1}
    </span>
  );
}

/** What a diagram consists of in one line, for lists. */
export const diagramInWords = ({ name, layers }: Diagram): string =>
  `${name || 'Diagram'}: ${layers.map((layer) => layer.name || 'Layer').join(' | ')}`;

export const layerCount = (count: number): string => `${count} ${count === 1 ? 'layer' : 'layers'}`;
