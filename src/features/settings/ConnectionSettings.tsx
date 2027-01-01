import { ArrowDown, ArrowLeftRight, ArrowUp, Ellipsis, Plus, Trash2 } from 'lucide-react';
import { selectRelationshipTypes, transact, undoHandle, useEntities } from '@/data';
import {
  createRelationshipType,
  deleteRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  LINE_STYLES,
  moveBy,
  reorder,
  updateRelationshipType,
  type Id,
  type LineStyle,
  type RelationshipType,
} from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import { capitalize, plural } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { colorEntries } from '@/shared/ui/color-menu';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { SettingGroup } from '@/shared/ui/SettingRow';

/** In Tech and Life, what connects two concepts is called a line. */
const WORDS = IS_NEW
  ? { one: 'line', kind: 'kind of line', kinds: 'kinds of line' }
  : { one: 'connection', kind: 'kind of connection', kinds: 'kinds of connection' };

const update = (id: Id, patch: Parameters<typeof updateRelationshipType>[2], label: string) =>
  transact({ label }, (tx) => updateRelationshipType(tx, id, patch));

const move = (ids: readonly Id[], id: Id, by: number) =>
  transact({ label: `Reorder ${WORDS.kinds}` }, (tx) =>
    reorder(tx, 'relationshipTypes', moveBy(ids, id, by)),
  );

function remove(type: RelationshipType, usage: number): void {
  transact({ label: `Delete ${WORDS.kind}` }, (tx) => deleteRelationshipType(tx, type.id));
  toast({
    title: `Deleted “${type.name}”${IS_NEW ? '' : ' in Main and Draft'}`,
    description: [
      'It is in the trash.',
      ...(usage > 0 ? [`${plural(usage, WORDS.one)} became “related to” instead.`] : []),
    ].join(' '),
    action: { label: 'Undo', onClick: undoHandle() },
  });
}

const DASHES: Record<LineStyle, string | undefined> = {
  solid: undefined,
  dashed: '7 5',
  dotted: '1.5 5',
};

/** The kinds of connection between concepts, how they read and how boards draw them. The same in both workspaces. */
export function ConnectionSettings() {
  const types = useEntities(selectRelationshipTypes);
  const relationships = useEntities((state) => state.relationships);
  const usage = new Map<Id, number>();
  for (const { typeId } of relationships.values()) usage.set(typeId, (usage.get(typeId) ?? 0) + 1);
  const ids = types.map(({ id }) => id);

  return (
    <SettingGroup
      title={capitalize(WORDS.kinds)}
      description="How concepts can be related, in the wording of both sides. For example, a service “uses” a cache, and the cache is “used by” the service."
    >
      {!IS_NEW && (
        <p className="mb-3 flex items-center gap-2 text-fg-muted">
          <ArrowLeftRight size={14} aria-hidden className="shrink-0" />
          <span>
            <span className="font-medium text-fg">Shared by Main and Draft.</span> What you change
            here changes in both.
          </span>
        </p>
      )}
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
                onCommit={(name) => update(type.id, { name }, `Rename ${WORDS.kind}`)}
                className="font-medium"
              />
              {type.directed ? (
                <InlineEdit
                  label={`Wording of ${type.name} from the other side`}
                  value={type.inverseName}
                  required
                  onCommit={(inverseName) =>
                    update(type.id, { inverseName }, `Rename ${WORDS.kind}`)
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
                      onSelect: () => remove(type, count),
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
          transact({ label: `Add ${WORDS.kind}` }, (tx) =>
            createRelationshipType(tx, { name: `new ${WORDS.one}` }),
          )
        }
      >
        Add kind
      </Button>
    </SettingGroup>
  );
}
