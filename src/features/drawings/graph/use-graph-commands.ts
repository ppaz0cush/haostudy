import { useReactFlow } from '@xyflow/react';
import { selectAdjacency, transact, useEntities } from '@/data';
import {
  addArrow,
  addFrame,
  addFrameAround,
  alignedPlaces,
  arrange,
  conceptNodes,
  conceptOfNode,
  copyPart,
  DEFAULT_FRAME_SIZE,
  findFreeCenter,
  findNode,
  forceLayout,
  makeConcept,
  moveTo,
  nodesInFrame,
  pastePart,
  planArrangement,
  pointTo,
  putBack,
  removeFrom,
  setHidden,
  setNoteOn,
  spreadPlaces,
  takeOffConcept,
  turnIntoLines,
  type Alignment,
  type Box,
  type Graph,
  type Id,
  type Place,
  type Point,
} from '@/domain';
import {
  centerOf,
  FIT_VIEW,
  fitBoxes,
  layeredLayout,
  revealBoxes,
  type ArrowEdge,
} from '@/features/graph-canvas';
import { routes } from '@/navigation';
import { onOneLine } from '@/domain';
import { plural } from '@/shared/lib/format';
import { usePreferences } from '@/shared/preferences';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { openConceptPicker } from '../nodes/concept-picker';
import { drawLine, lineKindMenu, removeLine, showLineNote } from '../nodes/lines';
import { showNoteOn } from '../nodes/note';
import { isTakenBackByCanvas } from '../say-undo';
import type { GraphEditing } from './editing';
import { existingConcept, linesNow, wordsOf } from './knowledge';
import type { GraphCanvasNode } from './nodes';
import { asDrawn, resizing, suggestSize, type Staying } from './sizes';

/** From one node to a new one that is connected with it. */
const APART = 76;

interface Options {
  editing: GraphEditing;
  /** The concept on whose page the graph is. */
  pageOf: Id | null;
  select: (ids: readonly string[]) => void;
  /** An arrow or a line. */
  choose: (id: string | null) => void;
  /** The keys are for the canvas again. */
  focus: () => void;
  elementOf: (id: string) => Element | null;
}

export type GraphCommands = ReturnType<typeof useGraphCommands>;

/** Everything that can be done on a graph, for menus, keys, buttons and gestures. */
export function useGraphCommands({ editing, pageOf, select, choose, focus, elementOf }: Options) {
  const flow = useReactFlow<GraphCanvasNode, ArrowEdge>();

  // Read on demand: commands run in event handlers and must see what is there then.
  const graphNow = () => editing.store.getState().graph;
  const knowledgeNow = () => useEntities.getState();
  /** As large as they are drawn. */
  const drawnNow = () =>
    graphNow().nodes.map((node) => asDrawn(node, wordsOf(node, knowledgeNow())));
  const isConcept = (id: string) => {
    const node = findNode(graphNow(), id);
    return node !== undefined && existingConcept(node, knowledgeNow()) !== null;
  };
  const reveal = (ids: readonly string[]) =>
    requestAnimationFrame(() =>
      revealBoxes(
        flow,
        drawnNow().filter(({ id }) => ids.includes(id)),
      ),
    );

  const add = (center: Point, from?: string, staying?: Staying) => {
    const shape = usePreferences.getState().newNodeShape;
    const id = editing.add(center, { from, shape, staying });
    select([id]);
    return id;
  };

  /** Goes on in the direction in which the arrow to this one came, and to the right from the first one. */
  const placeBeside = (id: string): { center: Point; staying: Staying } | null => {
    const nodes = drawnNow();
    const node = nodes.find((one) => one.id === id);
    if (!node) return null;
    const [into] = flow.getEdges().filter(({ target }) => target === id);
    const before = nodes.find((one) => one.id === into?.source);
    const [from, to] = [before && centerOf(before), centerOf(node)];
    const isDown = from !== undefined && Math.abs(to.y - from.y) > Math.abs(to.x - from.x);
    const sign = from ? Math.sign(isDown ? to.y - from.y : to.x - from.x) || 1 : 1;
    const size = suggestSize('', node.shape);
    const wanted = isDown
      ? { x: to.x, y: to.y + sign * (node.height / 2 + APART + size.height / 2) }
      : { x: to.x + sign * (node.width / 2 + APART + size.width / 2), y: to.y };
    const isForward = sign > 0;
    const staying = isDown ? (isForward ? 'top' : 'bottom') : isForward ? 'left' : 'right';
    return { center: findFreeCenter(nodes, wanted, size), staying };
  };

  const sayIsThere = (titles: readonly string[]) =>
    toast({
      title:
        titles.length === 1
          ? `“${onOneLine(titles[0]!)}” is on this graph already`
          : `${titles.length} concepts are on this graph already`,
    });

  /** Puts a concept that exists on a node, and turns the arrows to it into lines. */
  const point = (id: string, conceptId: Id) => {
    const existing = conceptNodes(graphNow()).get(conceptId);
    const title = knowledgeNow().concepts.get(conceptId)?.title ?? '';
    if (existing && existing.id !== id) {
      select([existing.id]);
      reveal([existing.id]);
      sayIsThere([title]);
      return;
    }
    editing.both((copy) => {
      const node = findNode(copy, id);
      if (!node) return;
      resizing(node, wordsOf(node, knowledgeNow()), () =>
        pointTo(node, routes.concept(conceptId), title),
      );
      transact({ label: 'Draw lines', isPossible: isTakenBackByCanvas }, (tx) =>
        turnIntoLines(tx, copy),
      );
    });
  };

  /** Each of them points to the concept that is called like it, or to a new one. `title` is what he calls that instead. */
  const pointByName = (ids: readonly string[], title?: string) => {
    if (!pageOf) return;
    const isThere: string[] = [];
    editing.both((copy) => {
      const nodes = copy.nodes.filter(
        (node) =>
          ids.includes(node.id) &&
          (title !== undefined || (node.text.trim() && !existingConcept(node, knowledgeNow()))),
      );
      if (nodes.length === 0) return;
      transact(
        {
          label: nodes.length === 1 ? 'Make a concept' : 'Make concepts',
          isPossible: isTakenBackByCanvas,
        },
        (tx, contents) => {
          for (const node of nodes) {
            const text = (title ?? node.text).trim();
            const made = makeConcept(tx, { text, note: node.note ?? '', pageOf });
            // A concept is on a graph once.
            if (conceptNodes(copy).has(made.concept.id)) {
              isThere.push(text);
              continue;
            }
            resizing(node, wordsOf(node, knowledgeNow()), () =>
              pointTo(node, made.link, made.concept.title),
            );
            // Its page begins with it. That of one that existed has another beginning.
            if (made.isNew) delete node.note;
            if (made.document) contents.addText(made.document);
          }
          turnIntoLines(tx, copy);
        },
      );
    });
    if (isThere.length > 0) sayIsThere(isThere);
  };

  const setNote = (id: string, note: string) =>
    editing.commit((copy) => setNoteOn(copy, id, note), `note ${id}`);

  /** On a node, an arrow or a line. */
  const showNote = (id: string, anchor: Element | DOMRect, isWriting: boolean) => {
    const graph = graphNow();
    const node = findNode(graph, id);
    const arrow = graph.arrows.find((one) => one.id === id);
    if (!node && !arrow) return showLineNote(id, anchor, isWriting);
    showNoteOn(node ? wordsOf(node, knowledgeNow()) : arrow!.text || 'this arrow', {
      anchor,
      isWriting,
      value: (node ?? arrow)!.note,
      onChange: (note) => setNote(id, note),
      ...(node && {
        isPointing: isConcept(id),
        onPoint: () =>
          commands.choosePointer(id, anchor, { onEscape: () => showNote(id, anchor, true) }),
      }),
    });
  };

  /** What is selected without what moves along with its frame. */
  const movable = (ids: readonly string[]): (Box & { id: string })[] => {
    const graph = graphNow();
    const frames = graph.frames.filter(({ id }) => ids.includes(id));
    const inFrames = new Set(frames.map(({ id }) => id));
    const nodes = drawnNow().filter(
      ({ id, frameId }) => ids.includes(id) && !inFrames.has(frameId ?? ''),
    );
    return [...nodes, ...frames];
  };
  const place = (places: readonly Place[], key?: string) =>
    editing.commit((copy) => moveTo(copy, places), key);

  const present = (): Graph => {
    const copy = structuredClone(graphNow());
    for (const node of copy.nodes) node.text = wordsOf(node, knowledgeNow());
    return copy;
  };
  const paste = (part: Graph, center: Point) => {
    let pasted = { added: [] as string[], present: [] as string[] };
    editing.commit((copy) => {
      pasted = pastePart(copy, part, center);
    });
    const ids = [...pasted.added, ...pasted.present];
    select(ids);
    reveal(ids);
    const count = pasted.present.length;
    if (count > 0) {
      toast({
        id: 'pasted',
        title: `${plural(count, 'concept')} ${count === 1 ? 'is' : 'are'} on this graph already`,
        description: count === 1 ? 'It stays where it is.' : 'They stay where they are.',
      });
    }
  };

  const arrangeAll = async (kind: 'layered' | 'organic', ids?: readonly string[]) => {
    editing.finish();
    const graph = graphNow();
    const isMeant = ({ id }: { id: string }) => !ids || ids.includes(id);
    const frames = graph.frames.filter(isMeant);
    const moving = new Set(frames.map(({ id }) => id));
    const isThere = new Set(graph.frames.map(({ id }) => id));
    const nodes = drawnNow()
      .filter((node) => isMeant(node) || moving.has(node.frameId ?? ''))
      .map((node) => ({
        ...node,
        // Of a frame that stays, only the nodes themselves are arranged, where they are.
        frameId: node.frameId && moving.has(node.frameId) ? node.frameId : null,
      }));
    if (nodes.length + frames.length < 2) return;
    const links = flow.getEdges().map(({ source, target }) => ({ source, target }));
    const known = new Set(nodes.map(({ id }) => id));
    const plan = planArrangement(
      nodes,
      frames,
      links.filter(({ source, target }) => known.has(source) && known.has(target)),
    );
    const layOut = async ({ boxes, links: own }: (typeof plan.inside)[number]) =>
      kind === 'layered' ? layeredLayout(boxes, own) : forceLayout(boxes, own);
    const insides = await Promise.all(plan.inside.map(layOut));
    const arranged = plan.arranged(insides, await layOut(plan.outside(insides)));
    const before = new Map(graph.nodes.map((node) => [node.id, node.frameId]));
    editing.commit((copy) =>
      arrange(copy, {
        ...arranged,
        nodes: arranged.nodes.map((node) => {
          const old = before.get(node.id);
          return { ...node, frameId: node.frameId ?? (old && isThere.has(old) ? old : null) };
        }),
      }),
    );
    if (!ids) setTimeout(() => void flow.fitView(FIT_VIEW));
  };

  const commands = {
    add,
    isConcept,
    reveal,
    pointByName,
    point,
    setNote,
    showNote,
    paste,
    present,
    place,
    movable,
    canMakeConcepts: pageOf !== null,
    addBeside(id: string): void {
      const free = placeBeside(id);
      if (free) reveal([add(free.center, id, free.staying)]);
    },
    /** Near this place, where it covers nothing. */
    addNear(wanted: Point): void {
      const size = suggestSize('', 'rounded');
      reveal([add(findFreeCenter(drawnNow(), wanted, size))]);
    },
    /** Asks for the concept that a node points to. Something new is only there once it was chosen. */
    choosePointer(
      id: string,
      anchor: PopupAnchor,
      { isNew = false, onEscape }: { isNew?: boolean; onEscape?: () => void } = {},
    ): void {
      const node = findNode(graphNow(), id);
      if (!node) return;
      const { x, y } = centerOf(node);
      const [into] = graphNow().arrows.filter(({ to }) => to === id);
      if (isNew) editing.cancel();
      /** Writes the name on a new one, so that it stays. */
      const target = (title: string) => {
        if (!isNew) return id;
        const next = add({ x, y }, into?.from);
        editing.change(title);
        editing.finish();
        return next;
      };
      openConceptPicker(anchor, {
        words: isNew ? '' : wordsOf(node, knowledgeNow()),
        conceptId: existingConcept(node, knowledgeNow()),
        ...(onEscape && { onEscape }),
        onChosen: (conceptId) => {
          const existing = conceptNodes(graphNow()).get(conceptId);
          // Nothing new for something that is there: an arrow leads to it instead.
          if (isNew && existing) {
            if (into) commands.connect(into.from, existing.id);
            else point('', conceptId);
          } else {
            point(
              target(onOneLine(knowledgeNow().concepts.get(conceptId)?.title ?? '')),
              conceptId,
            );
          }
          focus();
        },
        onNew: pageOf
          ? (title) => {
              pointByName([target(title)], title);
              focus();
            }
          : null,
      });
    },
    takeOff(id: string): void {
      editing.commit((copy) => {
        const node = findNode(copy, id);
        if (!node) return;
        takeOffConcept(copy, id, wordsOf(node, knowledgeNow()), linesNow(copy, knowledgeNow()));
      });
    },
    showName(id: string): void {
      editing.commit((copy) => {
        const node = findNode(copy, id);
        const title = knowledgeNow().concepts.get(conceptOfNode(node ?? {}) ?? '')?.title;
        if (!node || title === undefined) return;
        resizing(node, node.text, () => Object.assign(node, { isNamed: true, text: title }));
      });
    },
    /** Between two concepts, it is a line, which is everywhere. Otherwise it is only drawn. `at` is where the kinds are offered. */
    connect(from: string, to: string, at?: Point): void {
      const graph = graphNow();
      const [source, target] = [findNode(graph, from), findNode(graph, to)];
      if (!source || !target || from === to) return;
      const [sourceId, targetId] = [source, target].map((node) =>
        existingConcept(node, knowledgeNow()),
      );
      if (!sourceId || !targetId) {
        let id: string | null = null;
        editing.commit((copy) => {
          id = addArrow(copy, { from, to })?.id ?? null;
        });
        return choose(id);
      }
      editing.finish();
      const id = drawLine(sourceId, targetId);
      if (!id) return;
      if (graph.hiddenLineIds.includes(id)) {
        editing.commit((copy) => setHidden(copy, [id], false));
      }
      choose(id);
      if (at) openMenu(at, lineKindMenu(id, at));
    },
    hideLine(id: string): void {
      editing.commit((copy) => setHidden(copy, [id], true));
      toast({
        title: 'Line hidden on this graph',
        description:
          'The two concepts are still connected. Show it again in the menu of the canvas.',
      });
    },
    showHidden(): void {
      editing.commit((copy) => {
        copy.hiddenLineIds = [];
      });
    },
    countHidden: () =>
      graphNow().hiddenLineIds.filter((id) => {
        const line = knowledgeNow().relationships.get(id);
        const there = conceptNodes(graphNow());
        return line && there.has(line.sourceId) && there.has(line.targetId);
      }).length,
    /** An arrow that is only drawn goes here, and a line goes everywhere. */
    removeArrow(id: string): void {
      if (graphNow().arrows.some((arrow) => arrow.id === id)) {
        editing.commit((copy) => removeFrom(copy, [id]));
      } else removeLine(id);
      choose(null);
    },
    remove(ids: readonly string[]): void {
      if (ids.length === 0) return;
      const concepts = ids.filter(isConcept).length;
      const before = graphNow();
      editing.commit((copy) => removeFrom(copy, ids));
      if (concepts === 0) return;
      toast({
        id: 'removed',
        title: `Removed ${plural(concepts, 'concept')} from this graph`,
        description: concepts === 1 ? 'Its page is still there.' : 'Their pages are still there.',
        // Something else may have been done since, and that stays.
        action: {
          label: 'Undo',
          onClick: () => editing.commit((copy) => putBack(copy, before, ids)),
        },
      });
    },
    nudge(ids: readonly string[], right: number, down: number): void {
      const places = movable(ids).map(({ id, x, y }) => ({ id, x: x + right, y: y + down }));
      if (places.length > 0) place(places, `nudge ${ids.join(' ')}`);
    },
    align: (ids: readonly string[], how: Alignment) => place(alignedPlaces(movable(ids), how)),
    spread: (ids: readonly string[], direction: 'across' | 'down') =>
      place(spreadPlaces(movable(ids), direction)),
    arrange: (kind: 'layered' | 'organic', ids?: readonly string[]) => void arrangeAll(kind, ids),
    /** Around these nodes, or with its middle at a place. Returns its id, to be named next. */
    addFrame(nodeIds: readonly string[], center: Point): string {
      const look = { title: 'Frame', color: 'gray' } as const;
      const { width, height } = DEFAULT_FRAME_SIZE;
      const added: string[] = [];
      editing.commit((copy) => {
        const frame =
          nodeIds.length > 0
            ? addFrameAround(copy, nodeIds, look)
            : addFrame(copy, {
                ...look,
                width,
                height,
                x: center.x - width / 2,
                y: center.y - height / 2,
              });
        added.push(frame.id);
      });
      select(added);
      return added[0]!;
    },
    inFrame: (frameId: string) => nodesInFrame(graphNow(), frameId).map(({ id }) => id),
    copy: (ids: readonly string[]): Graph | null => {
      const part = copyPart(present(), ids, selectAdjacency(knowledgeNow()));
      return part.nodes.length + part.frames.length > 0 ? part : null;
    },
    duplicate(ids: readonly string[]): void {
      const part = commands.copy(ids);
      const boxes = movable(ids);
      if (!part || boxes.length === 0) return;
      const [x, y] = [
        Math.min(...boxes.map((box) => box.x)),
        Math.min(...boxes.map((box) => box.y)),
      ];
      const right = Math.max(...boxes.map((box) => box.x + box.width));
      const bottom = Math.max(...boxes.map((box) => box.y + box.height));
      paste(part, { x: (x + right) / 2 + 24, y: (y + bottom) / 2 + 24 });
    },
    fit: () => void flow.fitView(FIT_VIEW),
    fitTo: (ids: readonly string[]) =>
      fitBoxes(
        flow,
        drawnNow().filter(({ id }) => ids.includes(id)),
      ),
    elementOf,
  };
  return commands;
}
