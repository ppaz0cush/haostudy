import { changeWiki, transact, undoHandle, undoWikiHandle, useEntities, useWiki } from '@/data';
import {
  createSubpage,
  deleteSubpage,
  moveBy,
  moveSubpage,
  putArticlesOn,
  putOnSubpages,
  reorder,
  subpagesIn,
  updateSubpage,
  type Id,
  type Subpage,
  type SubpageScope,
} from '@/domain';
import { IS_WIKI } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import { live, NOTHING_CHOSEN, type Live } from '@/shared/lib/live';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { PLACES } from './places';
import { openSubpagePicker } from './SubpagePicker';

const nameOf = (id: Id): string => useEntities.getState().subpages.get(id)?.name ?? '';

const NONE: readonly Id[] = [];

/** What is listed on pages: records of this kind, or the wikis. */
const recordsOf = (
  scope: SubpageScope,
): ReadonlyMap<Id, { subpageIds: readonly Id[] } & ({ title: string } | { name: string })> =>
  IS_WIKI ? useWiki.getState().articles : useEntities.getState()[scope];

const pagesOf = (scope: SubpageScope, id: Id): Live<readonly Id[]> =>
  IS_WIKI
    ? live(useWiki, ({ articles }) => articles.get(id)?.subpageIds ?? NONE)
    : live(useEntities, (state) => state[scope].get(id)?.subpageIds ?? NONE);

function put(
  label: string,
  scope: SubpageScope,
  ids: readonly Id[],
  change: { add?: readonly Id[]; remove?: readonly Id[] },
  undoScope?: string,
): void {
  if (IS_WIKI) changeWiki(label, (tx) => putArticlesOn(tx, ids, change));
  else transact({ label, scope: undoScope }, (tx) => putOnSubpages(tx, scope, ids, change));
}
const undoPut = (undoScope?: string) => (IS_WIKI ? undoWikiHandle() : undoHandle(undoScope));

function describe(scope: SubpageScope, ids: readonly Id[]): string {
  const [id] = ids;
  const record = ids.length === 1 && id ? recordsOf(scope).get(id) : undefined;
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
      description: `${IS_WIKI ? '' : 'It is in the trash, with its views. '}What was on it is still in ${PLACES[scope].name}.`,
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },

  /** `undoScope` selects the undo history; a board has its own. */
  putOn(scope: SubpageScope, ids: readonly Id[], subpageId: Id, undoScope?: string): void {
    put('Add to page', scope, ids, { add: [subpageId] }, undoScope);
    toast({
      title: `Added ${describe(scope, ids)} to “${nameOf(subpageId)}”`,
      action: { label: 'Undo', onClick: undoPut(undoScope) },
    });
  },

  takeOff(ids: readonly Id[], { id, scope, name }: Subpage): void {
    put('Remove from page', scope, ids, { remove: [id] });
    toast({
      title: `Removed ${describe(scope, ids)} from “${name}”`,
      description: `${ids.length === 1 ? 'It is' : 'They are'} still in ${PLACES[scope].name}.`,
      action: { label: 'Undo', onClick: undoPut() },
    });
  },

  /** Chooses the pages of one record. Several ones are added to a page. */
  choose(scope: SubpageScope, anchor: PopupAnchor, ids: readonly Id[], undoScope?: string): void {
    const [id] = ids;
    if (ids.length !== 1 || !id) {
      openSubpagePicker(scope, anchor, NOTHING_CHOSEN, (added) => {
        for (const subpageId of added) subpageActions.putOn(scope, ids, subpageId, undoScope);
      });
      return;
    }
    openSubpagePicker(scope, anchor, pagesOf(scope, id), (subpageIds) => {
      const before = recordsOf(scope).get(id)?.subpageIds ?? NONE;
      const remove = before.filter((other) => !subpageIds.includes(other));
      put('Set pages', scope, [id], { add: subpageIds, remove }, undoScope);
    });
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
