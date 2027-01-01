import { ArrowDown, ArrowUp, Ellipsis, Plus, Trash2 } from 'lucide-react';
import {
  countLinesElsewhere,
  selectRelationshipTypes,
  transact,
  undoHandle,
  useEntities,
} from '@/data';
import {
  createRelationshipType,
  deleteRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  isSharedKind,
  LINE_STYLES,
  moveBy,
  reorder,
  updateRelationshipType,
  type Id,
  type LineStyle,
  type RelationshipType,
} from '@/domain';
import { OTHER_SPACE, SPACE, SPACE_NAMES } from '@/shared/config/space';
import { capitalize } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { colorEntries } from '@/shared/ui/color-menu';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { confirm, openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { SettingGroup } from '@/shared/ui/SettingRow';

const update = (id: Id, patch: Parameters<typeof updateRelationshipType>[2], label: string) =>
  transact({ label }, (tx) => updateRelationshipType(tx, id, patch));

const move = (ids: readonly Id[], id: Id, by: number) =>
  transact({ label: 'Reorder kinds of line' }, (tx) =>
    reorder(tx, 'relationshipTypes', moveBy(ids, id, by)),
  );

/** Which lines lose it, here and in the other workspace, which the user does not see now. */
function describeLines(id: Id, here: number, there: number | null): string {
  if (!isSharedKind(id)) return `Lines of this kind: ${here}.`;
  const inThis = `Lines of this kind: ${here} in ${SPACE_NAMES[SPACE]}`;
  const other = SPACE_NAMES[OTHER_SPACE];
  return there === null
    ? `${inThis}. How many are in ${other} can only be seen with a connection.`
    : `${inThis}, ${there} in ${other}.`;
}

/** Asks only when lines change by it. */
async function remove({ id, name }: RelationshipType, usage: number): Promise<void> {
  const elsewhere = await countLinesElsewhere(id);
  const isUsed = usage > 0 || elsewhere !== 0;
  if (isUsed) {
    const isConfirmed = await confirm({
      title: isSharedKind(id) ? `Delete “${name}” in Tech and Life?` : `Delete “${name}”?`,
      description: `${describeLines(id, usage, elsewhere)} They become “related to”, and get it back when you take it out of the trash.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!isConfirmed) return;
  }
  transact({ label: 'Delete kind of line' }, (tx) => deleteRelationshipType(tx, id));
  toast({
    title: `Deleted “${name}”`,
    description: `It is in the trash.${isUsed ? ' Its lines are “related to” now.' : ''}`,
    action: { label: 'Undo', onClick: undoHandle() },
  });
}

const DASHES: Record<LineStyle, string | undefined> = {
  solid: undefined,
  dashed: '7 5',
  dotted: '1.5 5',
};

/** The kinds of line between concepts, how they read and how drawings show them. */
export function ConnectionSettings() {
  const types = useEntities(selectRelationshipTypes);
  const relationships = useEntities((state) => state.relationships);
  const usage = new Map<Id, number>();
  for (const { typeId } of relationships.values()) usage.set(typeId, (usage.get(typeId) ?? 0) + 1);
  const ids = types.map(({ id }) => id);

  return (
    <SettingGroup
      title="Kinds of line"
      description="The same in Tech and Life. How concepts can be related, in the wording of both sides. For example, a service “uses” a cache, and the cache is “used by” the service."
    >
      <div className="grid grid-cols-[2.75rem_1fr_1fr_5rem_1.75rem] items-center gap-x-3">
        <div className="col-span-full grid h-7 grid-cols-subgrid items-center border-b border-line text-xs font-medium text-fg-faint">
          <span>Look</span>
          <span>Reads</span>
          <span>From the other side</span>
          <span className="text-right">Used here</span>
          <span />
        </div>
        {types.map((type, index) => {
          const count = usage.get(type.id) ?? 0;
          return (
            <div
              key={type.id}
              className="col-span-full grid min-h-9 grid-cols-subgrid items-center border-b border-line py-1"
            >
              <button
                type="button"
                aria-label={`Look of ${type.name}`}
                data-tone={type.color}
                onClick={(event) =>
                  openMenu(event.currentTarget, [
                    { type: 'label', label: 'Line' },
                    ...LINE_STYLES.map((line) => ({
                      label: capitalize(line),
                      checked: line === type.line,
                      onSelect: () => update(type.id, { line }, 'Change line'),
                    })),
                    { type: 'separator' },
                    { type: 'label', label: 'Color' },
                    ...colorEntries(type.color, (color) =>
                      update(type.id, { color }, 'Change color'),
                    ),
                  ])
                }
                className="flex h-6 items-center justify-center rounded-md hover:bg-hover"
              >
                <svg width="30" height="10" aria-hidden className="text-tone-solid">
                  <path
                    d={type.directed ? 'M1,5 H21' : 'M1,5 H29'}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap={type.line === 'dotted' ? 'round' : undefined}
                    strokeDasharray={DASHES[type.line]}
                  />
                  {type.directed && <path d="M29,5 L21,1 V9 Z" fill="currentColor" />}
                </svg>
              </button>
              <InlineEdit
                label="Wording"
                value={type.name}
                required
                onCommit={(name) => update(type.id, { name }, 'Rename kind of line')}
                className="font-medium"
              />
              {type.directed ? (
                <InlineEdit
                  label={`Wording of ${type.name} from the other side`}
                  value={type.inverseName}
                  required
                  onCommit={(inverseName) =>
                    update(type.id, { inverseName }, 'Rename kind of line')
                  }
                />
              ) : (
                <span className="text-fg-faint">same, no direction</span>
              )}
              <span className="text-right text-fg-muted tabular-nums">{count}</span>
              <IconButton
                icon={Ellipsis}
                size="sm"
                label={`Actions for ${type.name}`}
                onClick={(event) =>
                  openMenu(event.currentTarget, [
                    {
                      label: 'Has a direction',
                      checked: type.directed,
                      onSelect: () =>
                        update(type.id, { directed: !type.directed }, 'Change direction'),
                    },
                    {
                      label: 'Move up',
                      icon: ArrowUp,
                      disabled: index === 0,
                      onSelect: () => move(ids, type.id, -1),
                    },
                    {
                      label: 'Move down',
                      icon: ArrowDown,
                      disabled: index === types.length - 1,
                      onSelect: () => move(ids, type.id, 1),
                    },
                    { type: 'separator' },
                    {
                      label: 'Delete',
                      icon: Trash2,
                      danger: true,
                      disabled: type.id === FALLBACK_RELATIONSHIP_TYPE_ID,
                      hint: type.id === FALLBACK_RELATIONSHIP_TYPE_ID ? 'always needed' : undefined,
                      onSelect: () => void remove(type, count),
                    },
                  ])
                }
              />
            </div>
          );
        })}
      </div>
      <Button
        icon={Plus}
        className="mt-3"
        onClick={() =>
          transact({ label: 'Add kind of line' }, (tx) =>
            createRelationshipType(tx, { name: 'new line' }),
          )
        }
      >
        Add kind
      </Button>
    </SettingGroup>
  );
}
