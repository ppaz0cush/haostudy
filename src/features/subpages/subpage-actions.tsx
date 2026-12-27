import { transact, undoHandle, useEntities } from '@/data';
import {
  createSubpage,
  deleteSubpage,
  moveBy,
  moveSubpage,
  putOnSubpages,
  reorder,
  subpagesIn,
  updateSubpage,
  type Id,
  type Subpage,
  type SubpageScope,
} from '@/domain';
import { plural } from '@/shared/lib/format';
import { live } from '@/shared/lib/live';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { PLACES } from './places';
import { openSubpagePicker } from './SubpagePicker';

const nameOf = (id: Id): string => useEntities.getState().subpages.get(id)?.name ?? '';

const NONE: readonly Id[] = [];

function describe(scope: SubpageScope, ids: readonly Id[]): string {
  const [id] = ids;
  const record = ids.length === 1 && id ? useEntities.getState()[scope].get(id) : undefined;
  if (!record) return plural(ids.length, PLACES[scope].noun);
  return `“${'title' in record ? record.title : record.name}”`;
}

/** Changes to pages made from the interface, with their wording and undo. */
export const subpageActions = {
  create: (name: string, place: Pick<Subpage, 'scope' | 'parentId'>): Subpage | null =>
    transact({ label: `Create page “${name}”` }, (tx) => createSubpage(tx, { name, ...place })),

  rename: (id: Id, name: string): void =>
    transact({ label: 'Rename page' }, (tx) => updateSubpage(tx, id, { name })),

  /** Among those in the same place. */
  moveBy(id: Id, by: number): void {
    transact({ label: 'Move page' }, (tx) => {
      const subpage = tx.get('subpages', id);
      if (!subpage) return;
      const ids = subpagesIn(tx.list('subpages'), subpage).map((other) => other.id);
      reorder(tx, 'subpages', moveBy(ids, id, by));
    });
  },

  moveTo: (id: Id, parentId: Id | null): boolean =>
    transact({ label: 'Move page' }, (tx) => moveSubpage(tx, id, parentId)),

  remove({ id, name, scope }: Subpage): void {
    const { subpages } = useEntities.getState();
    const inside = subpagesIn(subpages.values(), { scope, parentId: id }).length;
    transact({ label: 'Delete page' }, (tx) => deleteSubpage(tx, id));
    toast({
      title: `Deleted page “${name}”${inside > 0 ? ` and ${plural(inside, 'page')} in it` : ''}`,
      description: `It is in the trash, with its views. What was on it is still in ${PLACES[scope].name}.`,
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },

  /** `undoScope` selects the undo history; a board has its own. */
  putOn(scope: SubpageScope, ids: readonly Id[], subpageId: Id, undoScope?: string): void {
    transact({ label: 'Add to page', scope: undoScope }, (tx) =>
      putOnSubpages(tx, scope, ids, { add: [subpageId] }),
    );
    toast({
      title: `Added ${describe(scope, ids)} to “${nameOf(subpageId)}”`,
      action: { label: 'Undo', onClick: undoHandle(undoScope) },
    });
  },

  takeOff(ids: readonly Id[], { id, scope, name }: Subpage): void {
    transact({ label: 'Remove from page' }, (tx) =>
      putOnSubpages(tx, scope, ids, { remove: [id] }),
    );
    toast({
      title: `Removed ${describe(scope, ids)} from “${name}”`,
      description: `${ids.length === 1 ? 'It is' : 'They are'} still in ${PLACES[scope].name}.`,
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },

  /** Chooses the pages of one record. Several ones are added to a page. */
  choose(scope: SubpageScope, anchor: PopupAnchor, ids: readonly Id[], undoScope?: string): void {
    const [id] = ids;
    if (ids.length !== 1 || !id) {
      openSubpagePicker(scope, anchor, { get: () => NONE, subscribe: () => () => {} }, (added) => {
        for (const subpageId of added) subpageActions.putOn(scope, ids, subpageId, undoScope);
      });
      return;
    }
    openSubpagePicker(
      scope,
      anchor,
      live(useEntities, (state) => state[scope].get(id)?.subpageIds ?? NONE),
      (subpageIds) =>
        transact({ label: 'Set pages', scope: undoScope }, (tx) => {
          const before = tx.get(scope, id)?.subpageIds ?? NONE;
          const remove = before.filter((other) => !subpageIds.includes(other));
          putOnSubpages(tx, scope, [id], { add: subpageIds, remove });
        }),
    );
  },
};

/** Asks for nothing but a name. */
export function openNewSubpage(
  anchor: PopupAnchor,
  place: Pick<Subpage, 'scope' | 'parentId'>,
  onCreated: (subpage: Subpage) => void,
): void {
  openPopover(anchor, (close) => (
    <OptionEditor
      label="Page name"
      name=""
      onRename={(name) => {
        const subpage = subpageActions.create(name, place);
        if (subpage) onCreated(subpage);
      }}
      onDone={close}
    />
  ));
}

function SubpageName({ id, onDone }: { id: Id; onDone: () => void }) {
  const name = useEntities((state) => state.subpages.get(id)?.name);
  return name === undefined ? null : (
    <OptionEditor
      label="Page name"
      name={name}
      onRename={(next) => subpageActions.rename(id, next)}
      onDone={onDone}
    />
  );
}

export const openSubpageName = (anchor: PopupAnchor, id: Id): void =>
  openPopover(anchor, (close) => <SubpageName id={id} onDone={close} />);
