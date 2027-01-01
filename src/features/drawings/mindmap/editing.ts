import { createStore } from 'zustand/vanilla';
import {
  addChild,
  addSibling,
  branchesIn,
  changeMap,
  colorBelow,
  colorBranch,
  copyBranch,
  createBranch,
  detachBranch,
  findBranch,
  isSame,
  lookLike,
  moveBranch,
  readMindmap,
  removeBranch,
  type Branch,
  type ColorName,
  type JsonValue,
  type Mindmap,
} from '@/domain';
import { createUndo, NO_STEPS, turnOf, type GeneralHistory, type Steps } from '../steps';
import { findRoom, freeze, shiftBranch, sortMap, type Look } from './layout';

type Place = 'child' | 'sibling';

interface Writing {
  id: string;
  text: string;
  /** Where something new was added. It is gone again when nothing is written. */
  added?: { to: string; as: Place } | { at: { x: number; y: number } };
}

interface EditingState extends Steps<Mindmap> {
  map: Mindmap;
  writing: Writing | null;
  selectedId: string | null;
  /** The connection or line that is selected. */
  chosenId: string | null;
  connectingFrom: string | null;
}

/** What is around the map at the moment. */
interface Surroundings {
  look: (map: Mindmap) => Look;
  history: GeneralHistory;
  /** With what is being written. Opening a map and looking at it never calls this. */
  onChange: (map: Mindmap) => void;
  onWriting: (isWriting: boolean) => void;
}

const NOTHING = { writing: null, selectedId: null, chosenId: null, connectingFrom: null };

/** What an open text changes, as if it was finished. */
function withWriting(map: Mindmap, writing: Writing | null): Mindmap {
  if (!writing) return map;
  const { id, text, added } = writing;
  return changeMap(map, (copy) => {
    const branch = findBranch(copy.root, id);
    if (!branch) return;
    if (!text.trim() && added) removeBranch(copy, id);
    else if (text.trim()) setWords(branch, text.trim());
  });
}

function setWords(branch: Branch, text: string): void {
  // It can be called like the concept by now, although that has got another title since.
  if (branch.text === text && !branch.isNamed) return;
  branch.text = text;
  delete branch.isNamed;
}

export type MapEditing = ReturnType<typeof createEditing>;

/**
 * What can be done with a mindmap, and undo. Every change is reported at once, also each letter of an open text, so that nothing
 * is lost when the page is closed. `presentTurn` is that of the general history: older steps were done before the user came here,
 * and he cannot see what they were.
 */
export function createEditing(scene: JsonValue, presentTurn: number) {
  let around: Surroundings;
  const look = (map: Mindmap) => around.look(map);
  const onChange = (map: Mindmap) => around.onChange(map);
  const onWriting = (isWriting: boolean) => around.onWriting(isWriting);
  const store = createStore<EditingState>()(() => ({
    map: readMindmap(scene),
    ...NO_STEPS,
    ...NOTHING,
  }));
  const { getState: get, setState: set } = store;
  /** What he has made or selected here, the latest at the end. Some of it can be gone. */
  const recent = new Set<string>();
  store.subscribe(({ selectedId }, before) => {
    if (!selectedId || selectedId === before.selectedId) return;
    recent.delete(selectedId);
    recent.add(selectedId);
  });
  /** The branch before a new one: the one from which it is added. He is on none on an empty place, or when nothing is selected. */
  const branchBefore = (from?: string): string => {
    const { map, selectedId } = get();
    const { root } = map;
    if (from && (selectedId || from !== root.id)) return from;
    return [...recent].findLast((id) => findBranch(root, id)) ?? root.id;
  };
  const steps = createUndo<Mindmap>(presentTurn, {
    history: () => around.history,
    get: () => ({ ...get(), present: get().map }),
    put: (map, next) => set({ map, ...next }),
  });

  /** The note that was written last, and the step that this was. */
  let noted: { id: string; changedAt: number } | null = null;
  /** Whether something of the open text was reported, which has to be taken back when it is given up. */
  let isReported = false;
  /** What could be redone before something new was added, for when nothing is written on it. */
  let beforeAdding: Pick<EditingState, 'future' | 'changedAt'> = { future: [], changedAt: 0 };
  const takeBackWriting = (map: Mindmap) => {
    if (isReported) onChange(map);
  };

  const place = (copy: Mindmap, id: string) => {
    if (copy.isFree) findRoom(copy, id, look(copy));
  };
  const step = (edit: (copy: Mindmap) => void, along?: number): Mindmap => {
    const next = changeMap(get().map, edit);
    steps.step(next, along);
    return next;
  };
  const commit = (edit: (copy: Mindmap) => void) => onChange(step(edit));

  const select = (id: string | null) => {
    finish();
    set({ selectedId: id, chosenId: null });
  };
  const choose = (id: string | null) => {
    finish();
    set({ chosenId: id, selectedId: null });
  };
  const open = (writing: Writing) => {
    isReported = false;
    set({ writing, selectedId: writing.id, chosenId: null, connectingFrom: null });
    onWriting(true);
  };

  const noteRedo = () => {
    const { future, changedAt } = get();
    beforeAdding = { future, changedAt };
  };

  function add(id: string, as: Place): void {
    finish();
    const [branch, before] = [createBranch(), branchBefore(id)];
    noteRedo();
    step((copy) => {
      lookLike(copy, branch, before);
      if (as === 'child') addChild(copy, id, branch);
      else addSibling(copy, id, branch);
      place(copy, branch.id);
    });
    open({ id: branch.id, text: '', added: { to: id, as } });
  }

  function addLoose(point: { x: number; y: number }): void {
    finish();
    const [branch, before] = [createBranch(), branchBefore()];
    noteRedo();
    step((copy) => {
      lookLike(copy, branch, before);
      putLoose(copy, branch, point);
    });
    open({ id: branch.id, text: '', added: { at: point } });
  }
  function putLoose(copy: Mindmap, branch: Branch, { x, y }: { x: number; y: number }): void {
    freeze(copy, look(copy));
    addChild(copy, copy.root.id, {
      ...branch,
      isLoose: true,
      side: 'right',
      at: { x, y, side: 'right' },
    });
  }

  /** `text` takes the place of what is there. */
  function write(id: string, text?: string): void {
    finish();
    const { map } = get();
    const branch = findBranch(map.root, id);
    if (branch) open({ id, text: text ?? look(map).wordsOf(branch) });
  }

  function change(text: string): void {
    const { writing, map } = get();
    if (!writing) return;
    const next = { ...writing, text };
    isReported = true;
    set({ writing: next });
    onChange(withWriting(map, next));
  }

  const takeOutNew = () => {
    const { past } = get();
    const before = past.at(-1)!.state;
    set({ map: before, past: past.slice(0, -1), ...beforeAdding });
    takeBackWriting(before);
  };

  function finish(then?: Place): void {
    const { writing, map } = get();
    if (!writing) return;
    const { id, added } = writing;
    const text = writing.text.trim();
    const branch = findBranch(map.root, id);
    const before = branch && look(map).wordsOf(branch);
    set({ writing: null });
    if (added) {
      if (!text) {
        set({ selectedId: 'to' in added ? added.to : null });
        takeOutNew();
        onWriting(false);
        return;
      }
      // Creating something and naming it is one step.
      const named = withWriting(map, writing);
      set({ map: named });
      onChange(named);
    } else if (text && text !== before) {
      commit((copy) => setWords(findBranch(copy.root, id)!, text));
    } else if (!text && branch?.link) {
      commit((copy) => {
        findBranch(copy.root, id)!.isNamed = true;
      });
    } else takeBackWriting(map);
    onWriting(false);
    if (then) add(id, then);
  }

  function cancel(): void {
    const { writing, map } = get();
    if (!writing) return;
    const { added } = writing;
    set({ writing: null });
    if (added) {
      set({ selectedId: 'to' in added ? added.to : null });
      takeOutNew();
    } else takeBackWriting(map);
    onWriting(false);
  }

  const show = (map: Mindmap) => {
    const { selectedId } = get();
    const ids = new Set(branchesIn(map.root).map(({ id }) => id));
    set({
      map,
      chosenId: null,
      connectingFrom: null,
      selectedId: selectedId && ids.has(selectedId) ? selectedId : null,
    });
  };

  function undo(): void {
    finish();
    showStep(steps.undo());
  }

  function redo(): void {
    finish();
    showStep(steps.redo());
  }
  function showStep(map: Mindmap | null): void {
    noted = null;
    if (!map) return;
    show(map);
    onChange(map);
  }

  /** Puts one that says something already where a new one was just about to be written. */
  function put(branch: Branch, where: NonNullable<Writing['added']>): void {
    const before = branchBefore('to' in where ? where.to : undefined);
    commit((copy) => {
      lookLike(copy, branch, before);
      if ('at' in where) return putLoose(copy, branch, where.at);
      if (where.as === 'child') addChild(copy, where.to, branch);
      else addSibling(copy, where.to, branch);
      place(copy, branch.id);
    });
    set({ selectedId: branch.id, chosenId: null });
  }

  /** Choosing the color that is there already is no step. */
  const recolor = (edit: (copy: Mindmap) => void) => {
    const { map } = get();
    if (!isSame(changeMap(map, edit), map)) commit(edit);
  };

  /** What it is called now is shown when nothing else was written, or the same. */
  const setLink = (branch: Branch, link: string, title: string) => {
    const isNamed = branch.isNamed || !branch.text.trim() || branch.text.trim() === title.trim();
    branch.link = link;
    if (isNamed) Object.assign(branch, { text: title, isNamed });
    else delete branch.isNamed;
  };

  return {
    store,
    /** Before anything is done with it, and whenever something of it has changed. */
    surroundWith(next: Surroundings): void {
      around = next;
    },
    select,
    choose,
    add,
    addLoose,
    write,
    change,
    finish,
    cancel,
    undo,
    redo,

    /** From another tab or computer. Undo would bring back what was there before, without a word. */
    receive(next: JsonValue): void {
      const isWriting = get().writing !== null;
      steps.forget();
      noted = null;
      set({ past: [], future: [], writing: null });
      show(readMindmap(next));
      if (isWriting) onWriting(false);
    },
    link(id: string, link: string, title: string): void {
      commit((copy) => {
        const branch = findBranch(copy.root, id);
        if (branch) setLink(branch, link, title);
      });
    },
    /** Changes the knowledge and the map in one step. What `work` returns says what the map becomes. */
    both(work: () => (copy: Mindmap) => void): void {
      finish();
      let edit: (copy: Mindmap) => void = () => {};
      const along = turnOf(around.history, () => {
        edit = work();
      });
      onChange(step(edit, along));
    },
    /** On a branch or a line. An empty one takes it away. */
    setNote(id: string, note: string): void {
      const edit = (copy: Mindmap) => {
        for (const one of [...branchesIn(copy.root), ...copy.lines]) {
          if (one.id !== id) continue;
          if (note.trim()) one.note = note;
          else delete one.note;
        }
      };
      const { map, changedAt } = get();
      // It is called while somebody writes, and all of that is one step.
      const isGoingOn =
        noted?.id === id &&
        noted.changedAt === changedAt &&
        around.history.turns().changedAt < changedAt;
      if (isGoingOn) {
        const next = changeMap(map, edit);
        steps.extend(next);
        onChange(next);
      } else commit(edit);
      noted = { id, changedAt: get().changedAt };
    },
    unlink(id: string): void {
      commit((copy) => {
        const branch = findBranch(copy.root, id);
        if (!branch) return;
        branch.text = look(copy).wordsOf(branch);
        delete branch.link;
        delete branch.isNamed;
      });
    },
    showTitle(id: string): void {
      commit((copy) => {
        const branch = findBranch(copy.root, id);
        if (branch?.link) branch.isNamed = true;
      });
    },
    /** A branch that leads to something, below another one or wherever something new was just about to be written. */
    addLinked(where: NonNullable<Writing['added']>, link: string, title: string): void {
      const branch = createBranch();
      setLink(branch, link, title);
      put(branch, where);
    },
    /** A branch with these words, wherever something new was just about to be written. */
    addNamed: (where: NonNullable<Writing['added']>, text: string) =>
      put(createBranch(text), where),
    /** Below the selected one, or in the middle of what is visible when there is none. What comes from a mindmap says how it looks. */
    paste(branches: readonly Branch[], point: { x: number; y: number }): void {
      const { selectedId } = get();
      const copies = branches.map(copyBranch);
      if (copies.length === 0) return;
      const before = branchBefore(selectedId ?? undefined);
      commit((copy) => {
        for (const [index, branch] of copies.entries()) {
          if (!branch.tone) lookLike(copy, branch, before);
          if (selectedId) {
            addChild(copy, selectedId, branch);
            place(copy, branch.id);
          } else {
            putLoose(copy, branch, point);
            if (index > 0) place(copy, branch.id);
          }
        }
      });
      set({ selectedId: copies[0]!.id });
    },
    remove(id: string): void {
      if (id === get().map.root.id) return;
      let next = '';
      commit((copy) => {
        next = removeBranch(copy, id);
      });
      set({ selectedId: next });
    },
    toggleFold(id: string): void {
      const { map } = get();
      if (id === map.root.id || !findBranch(map.root, id)?.children.length) return;
      commit((copy) => {
        const branch = findBranch(copy.root, id)!;
        if (branch.isFolded) delete branch.isFolded;
        else branch.isFolded = true;
        if (copy.isFree) freeze(copy, look(copy));
      });
      set({ selectedId: id });
    },
    detach(id: string): void {
      commit((copy) => {
        freeze(copy, look(copy));
        detachBranch(copy, id);
      });
    },
    /** Null: like the one above it. */
    color: (id: string, tone: ColorName | null) => recolor((copy) => colorBranch(copy, id, tone)),
    colorBelow: (id: string) => recolor((copy) => colorBelow(copy, id)),
    drop(
      id: string,
      by: { dx: number; dy: number },
      targetId: string | null,
      isLeft: boolean,
    ): void {
      commit((copy) => {
        if (targetId) {
          moveBranch(copy, id, targetId, isLeft ? 'left' : 'right');
          return place(copy, id);
        }
        freeze(copy, look(copy));
        shiftBranch(copy, id, by, look(copy));
      });
      set({ selectedId: id, chosenId: null });
    },
    sort: () => commit((copy) => sortMap(copy, look(copy))),
    toggleConnections: () =>
      commit((copy) => {
        if (copy.hidesConnections) delete copy.hidesConnections;
        else copy.hidesConnections = true;
      }),
    connectFrom: (id: string | null) => {
      finish();
      set({ connectingFrom: id });
    },
    /** Between two branches of which at least one is no concept. Returns the id of the one that is there afterwards. */
    addLine(from: string, to: string): string {
      const isBetween = (line: { from: string; to: string }) =>
        (line.from === from && line.to === to) || (line.from === to && line.to === from);
      const existing = get().map.lines.find(isBetween);
      const id = existing?.id ?? crypto.randomUUID();
      if (!existing) commit((copy) => copy.lines.push({ id, from, to, text: '' }));
      return id;
    },
    setLineText(id: string, text: string): void {
      commit((copy) => {
        const line = copy.lines.find((one) => one.id === id);
        if (line) line.text = text.trim();
      });
    },
    turnLine(id: string): void {
      commit((copy) => {
        const line = copy.lines.find((one) => one.id === id);
        if (line) [line.from, line.to] = [line.to, line.from];
      });
    },
    removeLine(id: string): void {
      commit((copy) => {
        copy.lines = copy.lines.filter((line) => line.id !== id);
      });
      set({ chosenId: null });
    },
    /** Opens the branches that it is folded away in. */
    reveal(id: string): void {
      const { map } = get();
      const closed = branchesIn(map.root).filter(
        (branch) => branch.isFolded && branch.id !== id && findBranch(branch, id),
      );
      if (closed.length > 0) {
        const ids = new Set(closed.map((branch) => branch.id));
        commit((copy) => {
          for (const branch of branchesIn(copy.root))
            if (ids.has(branch.id)) delete branch.isFolded;
          if (copy.isFree) freeze(copy, look(copy));
        });
      }
      select(id);
    },
  };
}

/** The map with what is being written on it. */
export const shownMap = ({ map, writing }: Pick<EditingState, 'map' | 'writing'>): Mindmap =>
  writing
    ? changeMap(map, (copy) => {
        const branch = findBranch(copy.root, writing.id);
        if (!branch) return;
        branch.text = writing.text;
        delete branch.isNamed;
      })
    : map;
