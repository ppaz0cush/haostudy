import { createStore } from 'zustand/vanilla';
import {
  addChild,
  addSibling,
  branchesIn,
  changeMap,
  copyBranch,
  createBranch,
  detachBranch,
  findBranch,
  moveBranch,
  readMindmap,
  removeBranch,
  type Branch,
  type ColorName,
  type JsonValue,
  type Mindmap,
} from '@/domain';
import { findRoom, freeze, layout, shiftBranch, sortMap, type Look } from './layout';

type Place = 'child' | 'sibling';

interface Writing {
  id: string;
  text: string;
  /** Where something new was added. It is gone again when nothing is written. */
  added?: { to: string; as: Place } | { at: { x: number; y: number } };
}

interface Step {
  map: Mindmap;
  /** Its place among the steps that change the knowledge. */
  turn: number;
}

interface EditingState {
  map: Mindmap;
  past: readonly Step[];
  future: readonly Step[];
  /** The turn of what was changed here last. */
  changedAt: number;
  writing: Writing | null;
  selectedId: string | null;
  /** The connection or line that is selected. */
  chosenId: string | null;
  connectingFrom: string | null;
}

/** The history of what is no part of the map, such as a connection between two concepts. */
interface GeneralHistory {
  takeTurn: () => number;
  turns: () => { undo: number; redo: number; changedAt: number };
  undo: () => void;
  redo: () => void;
}

/** What is around the map at the moment. */
interface Surroundings {
  look: (map: Mindmap) => Look;
  history: GeneralHistory;
  /** With what is being written. Opening a map and looking at it never calls this. */
  onChange: (map: Mindmap) => void;
  onWriting: (isWriting: boolean) => void;
}

const MOST_STEPS = 200;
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
  let openedAt = presentTurn;
  let around: Surroundings;
  const look = (map: Mindmap) => around.look(map);
  const onChange = (map: Mindmap) => around.onChange(map);
  const onWriting = (isWriting: boolean) => around.onWriting(isWriting);
  const store = createStore<EditingState>()(() => ({
    map: readMindmap(scene),
    past: [],
    future: [],
    changedAt: 0,
    ...NOTHING,
  }));
  const { getState: get, setState: set } = store;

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
  const step = (edit: (copy: Mindmap) => void): Mindmap => {
    const { map, past } = get();
    const next = changeMap(map, edit);
    const turn = around.history.takeTurn();
    set({
      map: next,
      past: [...past, { map, turn }].slice(-MOST_STEPS),
      future: [],
      changedAt: turn,
    });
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
    const branch = createBranch();
    noteRedo();
    step((copy) => {
      if (as === 'child') addChild(copy, id, branch);
      else addSibling(copy, id, branch);
      place(copy, branch.id);
    });
    open({ id: branch.id, text: '', added: { to: id, as } });
  }

  function addLoose(point: { x: number; y: number }): void {
    finish();
    const branch = createBranch();
    noteRedo();
    step((copy) => putLoose(copy, branch, point));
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
    const before = past.at(-1)!.map;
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
    const { past, future, map } = get();
    const own = past.at(-1);
    const { undo: general } = around.history.turns();
    if (general > Math.max(openedAt, own?.turn ?? 0)) return around.history.undo();
    if (!own) return;
    set({ past: past.slice(0, -1), future: [...future, { map, turn: around.history.takeTurn() }] });
    show(own.map);
    onChange(own.map);
  }

  function redo(): void {
    finish();
    const { past, future, map, changedAt } = get();
    const own = future.at(-1);
    const general = around.history.turns();
    if (!own || own.turn < Math.max(general.redo, general.changedAt)) {
      if (general.redo > Math.max(openedAt, changedAt)) around.history.redo();
      return;
    }
    set({ future: future.slice(0, -1), past: [...past, { map, turn: around.history.takeTurn() }] });
    show(own.map);
    onChange(own.map);
  }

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
      openedAt = around.history.takeTurn();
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
      commit((copy) => {
        if ('at' in where) return putLoose(copy, branch, where.at);
        if (where.as === 'child') addChild(copy, where.to, branch);
        else addSibling(copy, where.to, branch);
        place(copy, branch.id);
      });
      set({ selectedId: branch.id, chosenId: null });
    },
    /** Below the selected one, or in the middle of what is visible when there is none. */
    paste(branches: readonly Branch[], point: { x: number; y: number }): void {
      const { selectedId } = get();
      const copies = branches.map(copyBranch);
      if (copies.length === 0) return;
      commit((copy) => {
        for (const [index, branch] of copies.entries()) {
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
        const placed = layout(copy, look(copy)).find((item) => item.branch.id === id);
        detachBranch(copy, id, placed?.tone ?? 'gray');
      });
    },
    setTone(id: string, tone: ColorName | null): void {
      commit((copy) => {
        const branch = findBranch(copy.root, id);
        if (!branch) return;
        if (tone) branch.tone = tone;
        else delete branch.tone;
      });
    },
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
