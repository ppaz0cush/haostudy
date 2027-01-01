import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { transact, useEntities, useUses } from '@/data';
import { setValue, TYPE_FIELD_ID, valueOf, type Concept, type Field } from '@/domain';
import { fieldKindOf } from '@/features/fields';
import { HAS_PRACTICE } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import { IconButton } from '@/shared/ui/Button';
import type { MenuItem, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { ValueButton } from '@/shared/ui/Property';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { conceptActions } from './concept-actions';
import { editMissed } from './missed';
import {
  choosePriority,
  chooseStatus,
  chooseTopics,
  PriorityTag,
  ResultTag,
  StatusTag,
  TopicTags,
  typeEntries,
  TypeTag,
} from './ready-fields';

/** Every fact about a concept that has a value, in one quiet row. What is empty can be added. */
export function ConceptFields({ concept }: { concept: Concept }) {
  const { id, typeId, topicIds, status, priority, lastResult, practicedAt, missed } = concept;
  const usedIn = useUses().countOf(id);
  const fields = useOwnFields(concept);
  const update = conceptActions.update;

  const empty: MenuItem[] = [
    ...fields
      .filter(({ value }) => value === undefined)
      .map(({ field, edit, Icon }) => ({ label: field.name, icon: Icon, onSelect: edit })),
    ...(HAS_PRACTICE && !missed
      ? [{ label: 'Missed', onSelect: (anchor: PopupAnchor) => editMissed(anchor, concept) }]
      : []),
  ].map(({ onSelect, ...entry }) => ({ ...entry, onSelect: () => onSelect(rowOf(id)) }));

  return (
    <div
      data-fields-of={id}
      role="group"
      aria-label="Fields"
      className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-fg-muted"
    >
      <ValueButton
        label="Type"
        onOpen={(anchor) =>
          openMenu(
            anchor,
            typeEntries(typeId, (next) => update([id], { typeId: next }, 'Change type')),
          )
        }
      >
        <TypeTag typeId={typeId} />
      </ValueButton>
      <ValueButton
        label="Topics"
        onOpen={(anchor) =>
          chooseTopics(anchor, {
            value: topicIds,
            onChange: (next) => update([id], { topicIds: next }, 'Set topics'),
          })
        }
      >
        {topicIds.length > 0 ? (
          <TopicTags ids={topicIds} />
        ) : (
          <span className="text-fg-faint">Topics</span>
        )}
      </ValueButton>
      <ValueButton
        label="Status"
        onOpen={(anchor) =>
          chooseStatus(anchor, {
            value: status,
            onChange: (next) => update([id], { status: next }, 'Set status'),
          })
        }
      >
        <StatusTag status={status} />
      </ValueButton>
      <ValueButton
        label="Priority"
        onOpen={(anchor) =>
          choosePriority(anchor, {
            value: priority,
            onChange: (next) => update([id], { priority: next }, 'Set priority'),
          })
        }
      >
        <PriorityTag priority={priority} />
      </ValueButton>
      {HAS_PRACTICE && lastResult && (
        <Fact label="Last result">
          <ResultTag rating={lastResult} />
          {practicedAt && <RelativeTime at={practicedAt} className="text-xs text-fg-faint" />}
        </Fact>
      )}
      {usedIn > 0 && (
        <Fact label="Drawings, links and lines in which it appears">
          <span className="text-xs text-fg-faint">{`Used in ${plural(usedIn, 'place')}`}</span>
        </Fact>
      )}
      {HAS_PRACTICE && missed && (
        <ValueButton label="Missed" onOpen={(anchor) => editMissed(anchor, concept)}>
          <span className="text-fg-faint">Missed</span>
          <span className="line-clamp-3 whitespace-pre-line">{missed}</span>
        </ValueButton>
      )}
      {fields.map(
        ({ field, value, edit, Value }) =>
          value !== undefined && (
            <ValueButton key={field.id} label={field.name} onOpen={edit}>
              <span className="text-fg-faint">{field.name}</span>
              <Value field={field} value={value} />
            </ValueButton>
          ),
      )}
      {empty.length > 0 && (
        <IconButton
          icon={Plus}
          size="sm"
          label="Add a field"
          aria-haspopup="menu"
          className="text-fg-faint"
          onClick={({ currentTarget }) => openMenu(currentTarget, empty)}
        />
      )}
    </div>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <span title={label} className="flex items-center gap-1.5">
    {children}
  </span>
);

const rowOf = (id: string): PopupAnchor =>
  document.querySelector(`[data-fields-of="${CSS.escape(id)}"]`) ?? { x: 0, y: 0 };

/** His own fields in their order, with what this concept has in them. Without those that only a later version of the app knows. */
function useOwnFields(concept: Concept) {
  const fields = useEntities((state) => state.fields);
  const choices = useEntities((state) => state.choices);
  return [...fields.values()]
    .filter(({ id }) => id !== TYPE_FIELD_ID)
    .toSorted((a, b) => a.order - b.order)
    .flatMap((field: Field) => {
      const kind = fieldKindOf(field.holds);
      if (!kind) return [];
      const value = valueOf(concept, field, choices);
      const edit = (anchor: PopupAnchor) =>
        kind.edit(anchor, {
          field,
          value,
          onChange: (next) =>
            transact({ label: `Set ${field.name}`, mergeKey: `${concept.id} ${field.id}` }, (tx) =>
              setValue(tx, [concept.id], field.id, next),
            ),
        });
      return [{ field, value, edit, Value: kind.Value, Icon: kind.icon }];
    });
}
