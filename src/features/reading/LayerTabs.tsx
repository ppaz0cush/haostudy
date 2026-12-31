import { ChevronDown, Layers, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { renameLayer, type Diagram, type DiagramLayer, type Id } from '@/domain';
import { layerCount, LayerNumber, layerTab } from '@/features/documents';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { createLayer, layerMenu } from './diagram-actions';
import type { TextAccess } from './text-access';

interface LayerTabsProps {
  text: TextAccess;
  diagram: Diagram;
  isEditing: boolean;
  currentId: Id;
  onChoose: (id: Id) => void;
  /** The layer that is being renamed. It is kept outside, because a new layer is shown and named at the same time. */
  renaming: Id | null;
  onRename: (id: Id | null) => void;
}

/** The layers of a diagram, from the overview to the details. */
export function LayerTabs({
  text,
  diagram,
  isEditing,
  currentId,
  onChoose,
  renaming,
  onRename: setRenaming,
}: LayerTabsProps) {
  const { layers } = diagram;
  const current = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (currentId) current.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [currentId]);
  const openLayerMenu = (layer: DiagramLayer, anchor: PopupAnchor) =>
    openMenu(
      anchor,
      layerMenu({
        layer,
        diagram,
        text,
        onRename: () => setRenaming(layer.blockId),
        onDuplicated: onChoose,
        onDeleted: () => {
          const index = layers.indexOf(layer);
          const next = layers[index - 1] ?? layers[index + 1];
          if (layer.blockId === currentId && next) onChoose(next.blockId);
        },
      }),
    );
  return (
    <div
      role="group"
      aria-label="Layers"
      className="flex h-11 shrink-0 [scrollbar-width:none] items-center gap-1.5 overflow-x-auto border-b border-line bg-panel px-3"
    >
      <span className="mr-1 flex shrink-0 items-center gap-1.5 text-xs text-fg-faint">
        <Layers size={14} aria-hidden />
        {layerCount(layers.length)}
      </span>
      {layers.map((layer, index) => {
        const { blockId: id, name } = layer;
        const isCurrent = id === currentId;
        return (
          <div
            key={id}
            ref={isCurrent ? current : undefined}
            onContextMenu={(event) => {
              if (!isEditing) return;
              event.preventDefault();
              openLayerMenu(layer, { x: event.clientX, y: event.clientY });
            }}
            className={layerTab(isCurrent)}
          >
            {renaming === id ? (
              <div className="w-40 px-1.5">
                <InlineEdit
                  label="Name of the layer"
                  value={name}
                  required
                  autoFocus
                  onCommit={(next) =>
                    text.change?.('Rename layer', (blocks) => renameLayer(blocks, id, next))
                  }
                  onDone={() => setRenaming(null)}
                />
              </div>
            ) : (
              <button
                type="button"
                aria-current={isCurrent ? 'true' : undefined}
                title={name}
                onClick={() => !isCurrent && onChoose(id)}
                onDoubleClick={() => isEditing && setRenaming(id)}
                className={cn(
                  'flex h-full max-w-60 items-center pl-1.5',
                  !(isCurrent && isEditing) && 'pr-2.5',
                )}
              >
                <LayerNumber index={index} isCurrent={isCurrent} />
                <span className="truncate">{name}</span>
              </button>
            )}
            {isEditing && isCurrent && renaming !== id && (
              <button
                type="button"
                aria-label={`Actions for the layer ${name}`}
                aria-haspopup="menu"
                onClick={(event) => openLayerMenu(layer, event.currentTarget)}
                className="flex h-full items-center rounded-md px-1.5 text-fg-faint hover:text-fg"
              >
                <ChevronDown size={13} aria-hidden />
              </button>
            )}
          </div>
        );
      })}
      {isEditing && (
        <IconButton
          icon={Plus}
          size="sm"
          label="New layer"
          onClick={() => {
            const id = createLayer(text, diagram);
            if (!id) return;
            onChoose(id);
            setRenaming(id);
          }}
        />
      )}
    </div>
  );
}
