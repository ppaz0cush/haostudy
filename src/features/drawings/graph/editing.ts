import { createStore } from 'zustand/vanilla';
import {
  addArrow,
  addNode,
  changeGraph,
  createNode,
  findNode,
  isSame,
  readGraph,
  removeFrom,
  restyle,
  setNodeText,
  type ColorName,
  type Graph,
  type GraphNode,
  type JsonValue,
  type NodeShape,
  type Point,
} from '@/domain';
import { createUndo, NO_STEPS, turnOf, type GeneralHistory, type Steps } from '../steps';
import { resizing, suggestSize, type Staying } from './sizes';

interface Writing {
  id: string;
  text: string;
  /** It was added for that, and is gone again when nothing is written. */
  isNew: boolean;
  /** It grows away from where its arrow comes from. */
  staying: Staying;
}

interface EditingState extends Steps<Graph> {
  graph: Graph;
  writing: Writing | null;
}

/** What is around the graph at the moment. */
interface Surroundings {
  /** What a node is called now, which can be the name of its concept. */
  wordsOf: (node: GraphNode) => string;
  history: GeneralHistory;
  /** With what is being written. Opening a graph and looking at it never calls this. */
  onChange: (graph: Graph) => void;
  onWriting: (isWriting: boolean) => void;
}

/** How long a key can be held down, or pressed again, for one step. */
const ONE_STEP = 3_000;

/** What an open text changes, as if it was finished. */
function withWriting(
  graph: Graph,
  writing: Writing | null,
  wordsOf: Surroundings['wordsOf'],
): Graph {
  if (!writing) return graph;
  const { id, text, isNew, staying } = writing;
  const words = text.trim();
  return changeGraph(graph, (copy) => {
    const node = findNode(copy, id);
    if (!node) return;
    if (!words && isNew) removeFrom(copy, [id]);
    else if (words && (words !== node.text || node.isNamed)) {
      resizing(node, wordsOf(node), () => setNodeText(node, words), staying);
    }
  });
}

export type GraphEditing = ReturnType<typeof createGraphEditing>;

/**
 * What can be done with a graph, and undo. Every change is reported at once, also each letter of an open text, so that nothing is lost when the page is closed.
 * `presentTurn` is that of the general history.
 */
export function createGraphEditing(scene: JsonValue, presentTurn: number) {
  let around: Surroundings;
  const store = createStore<EditingState>()(() => ({
    graph: readGraph(scene),
    ...NO_STEPS,
    writing: null,
  }));
  const { getState: get, setState: set } = store;
  const steps = createUndo<Graph>(presentTurn, {
    history: () => around.history,
    get: () => ({ ...get(), present: get().graph }),
    put: (graph, next) => set({ graph, ...next }),
  });

  /** Whether something of the open text was reported, which has to be taken back when it is given up. */
  let isReported = false;
  /** What could be redone before something new was added, for when nothing is written on it. */
  let beforeAdding: Pick<EditingState, 'future' | 'changedAt'> = { future: [], changedAt: 0 };
  let last: { key: string; at: number; changedAt: number } | null = null;

  const step = (edit: (copy: Graph) => void): void =>
    steps.step(changeGraph(get().graph, edit));
  const report = () => around.onChange(get().graph);

  /** `key` puts what is done several times in a row into one step, such as moving with the arrow keys. */
  function commit(edit: (copy: Graph) => void, key?: string): void {
    finish();
    const { graph, changedAt } = get();
    const next = changeGraph(graph, edit);
    // Nothing that could be redone is given up for something that changes nothing.
    if (isSame(next, graph)) return;
    const now = performance.now();
    const isGoingOn =
      key !== undefined &&
      last?.key === key &&
      last.changedAt === changedAt &&
      now - last.at < ONE_STEP &&
      around.history.turns().changedAt < changedAt;
    if (isGoingOn) steps.extend(next);
    else steps.step(next);
    last = key === undefined ? null : { key, at: now, changedAt: get().changedAt };
    report();
  }

  const open = (writing: Writing) => {
    isReported = false;
    set({ writing });
    around.onWriting(true);
  };

  /** Something new to write on at once, and an arrow to it. Returns its id. */
  function add(
    center: Point,
    {
      from,
      shape,
      staying = 'middle',
    }: { from?: string | undefined; shape: NodeShape; staying?: Staying | undefined },
  ) {
    finish();
    const node = createNode('', center, { shape, size: suggestSize('', shape) });
    const { future, changedAt } = get();
    beforeAdding = { future, changedAt };
    step((copy) => {
      addNode(copy, node);
      if (from) addArrow(copy, { from, to: node.id });
    });
    open({ id: node.id, text: '', isNew: true, staying });
    return node.id;
  }

  const takeOutNew = () => {
    const { past } = get();
    set({ graph: past.at(-1)!.state, past: past.slice(0, -1), ...beforeAdding });
    if (isReported) report();
  };

  function finish(): void {
    const { writing, graph } = get();
    if (!writing) return;
    set({ writing: null });
    const node = findNode(graph, writing.id);
    const words = writing.text.trim();
    if (!node) {
      // It was taken away meanwhile.
    } else if (writing.isNew) {
      if (words) {
        // Creating something and naming it is one step.
        set({ graph: withWriting(graph, writing, around.wordsOf) });
        report();
      } else takeOutNew();
    } else if (words && words !== around.wordsOf(node)) {
      step((copy) => Object.assign(copy, withWriting(copy, writing, around.wordsOf)));
      report();
    } else if (!words && node.link && !node.isNamed) {
      // Without words of its own, it is called like its concept.
      step((copy) => {
        findNode(copy, node.id)!.isNamed = true;
      });
      report();
    } else if (isReported) report();
    around.onWriting(false);
  }

  function showStep(graph: Graph | null): void {
    last = null;
    if (graph) report();
  }

  return {
    store,
    /** Before anything is done with it, and whenever something of it has changed. */
    surroundWith(next: Surroundings): void {
      around = next;
    },
    commit,
    add,
    finish,
    /** `text` takes the place of what is there. */
    write(id: string, text?: string): void {
      finish();
      const node = findNode(get().graph, id);
      if (node) {
        open({ id, text: text ?? around.wordsOf(node), isNew: false, staying: 'middle' });
      }
    },
    change(text: string): void {
      const { writing, graph } = get();
      if (!writing) return;
      const next = { ...writing, text };
      isReported = true;
      set({ writing: next });
      around.onChange(withWriting(graph, next, around.wordsOf));
    },
    cancel(): void {
      const { writing } = get();
      if (!writing) return;
      set({ writing: null });
      if (writing.isNew) takeOutNew();
      else if (isReported) report();
      around.onWriting(false);
    },
    undo(): void {
      finish();
      showStep(steps.undo());
    },
    redo(): void {
      finish();
      showStep(steps.redo());
    },
    /** From another tab or computer. */
    receive(next: JsonValue): void {
      const isWriting = get().writing !== null;
      steps.forget();
      last = null;
      set({ graph: readGraph(next), past: [], future: [], writing: null });
      if (isWriting) around.onWriting(false);
    },
    /** Changes the knowledge and the graph in one step. `change` gets the graph as it will be. */
    both(change: (copy: Graph) => void): void {
      finish();
      const { graph } = get();
      const copy = structuredClone(graph);
      const along = turnOf(around.history, () => change(copy));
      if (along === undefined && isSame(copy, graph)) return;
      steps.step(copy, along);
      report();
    },
    restyle(ids: readonly string[], style: { shape?: NodeShape; color?: ColorName | null }): void {
      commit((copy) => {
        const sized = style.shape ? copy.nodes.filter(({ id }) => ids.includes(id)) : [];
        const change = () => restyle(copy, ids, style);
        // All of them are changed by the innermost one.
        sized.reduce((inner, node) => () => resizing(node, around.wordsOf(node), inner), change)();
      });
    },
  };
}

/** The graph with what is being written on it. */
export const shownGraph = (
  graph: Graph,
  writing: Writing | null,
  wordsOf: Surroundings['wordsOf'],
): Graph =>
  writing
    ? changeGraph(graph, (copy) => {
        const node = findNode(copy, writing.id);
        if (!node) return;
        resizing(node, wordsOf(node), () => setNodeText(node, writing.text), writing.staying);
      })
    : graph;
