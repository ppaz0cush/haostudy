import './mindmap.css';
import {
  Background,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  ViewportPortal,
} from '@xyflow/react';
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';
import { useStore } from 'zustand';
import { historyTurns, redo, takeTurn, transact, undo, useEntities } from '@/data';
import {
  branchesIn,
  changeMap,
  findBranch,
  linkedItem,
  makeConcept,
  wordsOnMindmap,
  writeMindmap,
  type Branch,
  type Mindmap,
} from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { usePreferences } from '@/shared/preferences';
import { keyOf } from '@/shared/shortcuts';
import { Loading } from '@/shared/ui/feedback';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import type { DrawingDraft, DrawingEditorProps } from '../engine';
import { IS_NEW } from '@/shared/config/space';
import { LinkBar } from '../LinkBar';
import { sayUndo } from '../say-undo';
import { showLineNote } from '../nodes/lines';
import { showNoteOn } from '../nodes/note';
import { loadFont } from '../text-lines';
import { BranchBar } from './BranchBar';
import { BranchActionsContext, BranchView } from './BranchView';
import { copyBranchTo, MOST_PASTED, readPasted } from './clipboard';
import { PAGE_COLORS } from '../colors';
import { createEditing, shownMap } from './editing';
import {
  connectionsOn,
  lookOf,
  relatedTo,
  targetOf,
  useKnowledge,
  withPresentTitles,
  type Knowledge,
} from './knowledge';
import { FIT } from './fit';
import { boundsOf, freeze, layout, shiftBranch, type PlacedBranch } from './layout';
import { branchMenu, editLine, lineMenu, type BranchCommands } from './map-menus';
import { ActiveLabels, MapLines } from './MapLines';
import { MapToolbar } from './MapToolbar';
import { createNodeMaker, type BranchNode } from './nodes';
import { openRelated } from './related-picker';

const nodeTypes = { branch: BranchView };

/** Between something that is shown and the edge of the canvas. */
const MARGIN = 40;
/** What opens beside the canvas may have to be loaded first. */
const UNTIL_LAID_OUT = 1_500;
const NOBODY: ReadonlySet<string> = new Set();

/** On a page, these do the same as everywhere else in the app. All others belong to the canvas while it has the focus. */
const KEYS_OF_APP: ReadonlySet<string> = new Set([
  'mod+k',
  'mod+s',
  'mod+\\',
  'alt+arrowup',
  'alt+arrowdown',
  'alt+arrowleft',
  'alt+arrowright',
  // Closes what is open beside the canvas.
  'escape',
]);

const toDraft = (map: Mindmap, knowledge: Knowledge): DrawingDraft => {
  const present = withPresentTitles(map, knowledge);
  return {
    formatVersion: 1,
    scene: writeMindmap(present),
    plainText: wordsOnMindmap(present),
    fileIds: [],
    readFile: () => null,
  };
};

export function MindmapEditor(props: DrawingEditorProps) {
  // Without the font, it is only a little less exact.
  const { value } = useLoaded(null, () =>
    loadFont().then(
      () => true,
      () => true,
    ),
  );
  return value ? (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  ) : (
    <Loading />
  );
}

interface Drag {
  id: string;
  /** The map with everything where it is, so that nothing else moves. */
  base: Mindmap;
  movingIds: ReadonlySet<string>;
  from: { x: number; y: number };
  dx: number;
  dy: number;
  targetId: string | null;
}

function Canvas({
  content,
  onChange,
  onWriting,
  onClose,
  onLink,
  onPage,
  mapSupport,
}: DrawingEditorProps) {
  const flow = useReactFlow<BranchNode>();
  const area = useRef<HTMLDivElement>(null);
  const knowledge = useKnowledge();
  const hasGrid = usePreferences((state) => state.boardGrid);
  const isReadOnly = onPage?.isReadOnly ?? false;

  const [editing] = useState(() => createEditing(content.scene, takeTurn()));
  const { scopes, openId } = mapSupport ?? {};
  useLayoutEffect(() =>
    editing.surroundWith({
      look: (of) => lookOf(of, useEntities.getState()),
      history: {
        takeTurn,
        turns: () => historyTurns(scopes, openId),
        undo: () => sayUndo('undone', undo(scopes, openId)),
        redo: () => sayUndo('redone', redo(scopes, openId)),
      },
      onChange: (next) => onChange(() => toDraft(next, useEntities.getState())),
      onWriting,
    }),
  );
  const state = useStore(editing.store);
  const { map, writing, selectedId, chosenId, connectingFrom } = state;

  const known = useRef(content);
  useLayoutEffect(() => {
    if (known.current === content) return;
    known.current = content;
    editing.receive(content.scene);
  }, [content, editing]);

  /** Who only looks can open and close branches as well, and changes nothing by that. */
  const [turned, setTurned] = useState<ReadonlySet<string>>(NOBODY);
  if (!isReadOnly && turned.size > 0) setTurned(NOBODY);
  const [drag, setDrag] = useState<Drag | null>(null);
  /** With the keyboard, it would only cover the next branch, and every key does something already. */
  const [isPointing, setPointing] = useState(false);

  const shown = ((): Mindmap => {
    if (drag) {
      return changeMap(drag.base, (copy) =>
        shiftBranch(copy, drag.id, drag, lookOf(copy, knowledge)),
      );
    }
    if (turned.size === 0) return shownMap({ map, writing });
    return changeMap(map, ({ root }) => {
      for (const branch of branchesIn(root)) {
        if (turned.has(branch.id)) branch.isFolded = !branch.isFolded;
      }
    });
  })();
  const placed = layout(shown, lookOf(shown, knowledge));
  const [makeNodes] = useState(createNodeMaker);
  const nodes = makeNodes(placed, {
    map: shown,
    knowledge,
    selectedId: isReadOnly || chosenId ? null : selectedId,
    writingId: writing?.id ?? null,
    targetId: drag?.targetId ?? connectingFrom,
    movingIds: drag?.movingIds ?? NOBODY,
    isReadOnly: isReadOnly || connectingFrom !== null,
  });

  const focus = () => area.current?.focus({ preventScroll: true });
  const begin = useEffectEvent(() => {
    if (!onPage || onPage.mayTakeFocus()) focus();
  });
  useEffect(() => begin(), []);
  /** Of an empty one, what is in the middle comes first. */
  const beginEmpty = useEffectEvent(() => {
    const { map: now } = editing.store.getState();
    if (writeMindmap(now) === null && (!onPage || onPage.mayTakeFocus()))
      editing.write(now.root.id);
  });
  useEffect(() => {
    if (!isReadOnly) beginEmpty();
  }, [isReadOnly]);
  const isWriting = writing !== null;

  /** Moves the canvas only as far as needed. Of something that is larger than it, the beginning is shown. */
  const bringIntoView = (id: string) => {
    const item = placed.find(({ branch }) => branch.id === id);
    const canvas = area.current;
    if (!item || !canvas) return;
    const { x, y, zoom } = flow.getViewport();
    const by = (start: number, length: number, room: number) =>
      start < MARGIN
        ? MARGIN - start
        : Math.min(0, Math.max(MARGIN - start, room - MARGIN - start - length));
    const right = by(item.x * zoom + x, item.width * zoom, canvas.clientWidth);
    const down = by(item.y * zoom + y, item.height * zoom, canvas.clientHeight - 30);
    if (right || down) {
      void flow.setViewport({ x: x + right, y: y + down, zoom }, { duration: 160 });
    }
  };
  const showSelected = useEffectEvent((id: string) => {
    if (!drag) bringIntoView(id);
  });
  useEffect(() => {
    if (selectedId) showSelected(selectedId);
  }, [selectedId]);

  const showWanted = useEffectEvent((id: string) => {
    const found = branchesIn(map.root).filter(
      (branch) => branch.id === id || (branch.link && linkedItem(branch.link)?.id === id),
    );
    const visible = placed.filter(({ branch }) => found.some((one) => one.id === branch.id));
    if (visible.length === 0) return;
    const { x, y, width, height } = boundsOf(visible);
    void flow.setCenter(x + width / 2, y + height / 2, { zoom: 1, duration: 260 });
  });
  const focusId = onPage?.focusId ?? null;
  useEffect(() => {
    if (focusId) showWanted(focusId);
  }, [focusId]);

  const revealBeside = (id: string) => {
    const canvas = area.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => bringIntoView(id));
    observer.observe(canvas);
    setTimeout(() => observer.disconnect(), UNTIL_LAID_OUT);
  };
  useImperativeHandle(onPage?.handle, () => ({
    setLink(ids, link) {
      const [id] = ids;
      if (!id) return;
      if (link) editing.link(id, link, titleFor(link));
      else editing.unlink(id);
    },
    reveal: revealBeside,
    take: () => null,
    focus,
    undo: () => {
      editing.undo();
      return true;
    },
    redo: () => {
      editing.redo();
      return true;
    },
  }));

  const middle = () => {
    const box = area.current!.getBoundingClientRect();
    return flow.screenToFlowPosition({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  };
  /** A concept that was just created has no text yet, so on a page he goes on there. */
  const goOn = (id: string, link: string) => {
    if (onPage) onLink(link, NO_KEYS, id);
  };
  const isAlreadyThere = (link: string, except?: string): boolean => {
    const item = linkedItem(link);
    const { root } = editing.store.getState().map;
    const existing = branchesIn(root).find(
      (branch) => branch.id !== except && branch.link && linkedItem(branch.link)?.id === item?.id,
    );
    if (!existing) return false;
    editing.reveal(existing.id);
    toast({ title: `“${titleFor(link)}” is on this mindmap already` });
    return true;
  };

  const pageOf = mapSupport?.pageOf ?? null;
  /** In Tech and Life: the concept, its page and the branch are one step. */
  const makeItConcept = (id: string, given: { title?: string; note?: string } = {}) => {
    const branch = findBranch(editing.store.getState().map.root, id);
    const text = (given.title ?? branch?.text ?? '').trim();
    if (!branch || !pageOf || !text) return;
    const note = given.note ?? branch.note ?? '';
    editing.both(() => {
      const made = transact({ label: 'Make a concept' }, (tx, contents) => {
        const { link, concept, document } = makeConcept(tx, { text, note, pageOf });
        if (document) contents.addText(document);
        return { link, title: concept.title };
      });
      return ({ root }) => {
        const copy = findBranch(root, id);
        if (!copy) return;
        // What he has written on it stays, if he has called the concept something else.
        const isNamed = !copy.text.trim() || copy.text.trim() === made.title;
        copy.link = made.link;
        if (isNamed) Object.assign(copy, { text: made.title, isNamed });
        else delete copy.isNamed;
        delete copy.note;
      };
    });
  };
  const showNote = (id: string, anchor: Element | DOMRect, isWriting: boolean) => {
    const now = editing.store.getState().map;
    const branch = findBranch(now.root, id);
    const line = now.lines.find((one) => one.id === id);
    if (!branch && !line) return showLineNote(id, anchor, isWriting);
    const isText = branch && pageOf && branch.text.trim() && !targetOf(branch, knowledge)?.title;
    showNoteOn((branch ?? line)!.text || 'this', {
      anchor,
      isWriting,
      value: (branch ?? line)!.note,
      onChange: (note) => editing.setNote(id, note),
      ...(isText && { onMakeConcept: (note) => makeItConcept(id, { note }) }),
    });
  };

  const linkBranch = (branch: Branch, anchor: PopupAnchor) =>
    mapSupport?.pickLink(anchor, branch.text, {
      onNamed: (title) => {
        makeItConcept(branch.id, { title });
        focus();
      },
      onChosen: (link) => {
        if (!isAlreadyThere(link, branch.id)) editing.link(branch.id, link, titleFor(link));
        focus();
      },
      onCreated: (link) => {
        editing.link(branch.id, link, titleFor(link));
        goOn(branch.id, link);
      },
    });
  const commandsFor = (branch: Branch): BranchCommands => {
    const { link } = branch;
    const related = relatedTo(branch, map, knowledge);
    const isConcept = targetOf(branch, knowledge)?.title != null;
    return {
      ...(IS_NEW && {
        makeConcept:
          pageOf && !isConcept && branch.text.trim() ? () => makeItConcept(branch.id) : null,
        note: (anchor) =>
          showNote(
            branch.id,
            anchor instanceof Element ? anchor : new DOMRect(anchor.x, anchor.y, 0, 0),
            true,
          ),
      }),
      open: link ? (event) => onLink(link, event, branch.id) : null,
      link: mapSupport ? (anchor) => linkBranch(branch, anchor) : null,
      related:
        related.length > 0
          ? (anchor) =>
              openRelated(anchor, related, (added, title) =>
                editing.addLinked({ to: branch.id, as: 'child' }, added, title),
              )
          : null,
    };
  };

  /** “@” in a new branch: it is there as soon as something was chosen. */
  const refer = () => {
    const { writing: open, map: now } = editing.store.getState();
    const field = document.activeElement;
    if (!open || !mapSupport || !field) return;
    const { added, id: writtenId } = open;
    if (!added) {
      const node = field.closest('.map-node');
      editing.cancel();
      const branch = findBranch(now.root, writtenId);
      if (branch && node) linkBranch(branch, node);
      return;
    }
    const { x, bottom: y } = field.getBoundingClientRect();
    editing.cancel();
    mapSupport.pickLink({ x, y: y + 4 }, '', {
      onNamed: (title) => {
        editing.addNamed(added, title);
        const { selectedId: id } = editing.store.getState();
        if (id) makeItConcept(id, { title });
        focus();
      },
      onChosen: (link) => {
        if (!isAlreadyThere(link)) editing.addLinked(added, link, titleFor(link));
        focus();
      },
      onCreated: (link) => {
        editing.addLinked(added, link, titleFor(link));
        const { selectedId: id } = editing.store.getState();
        if (id) goOn(id, link);
      },
    });
  };

  const openConnection = (id: string, at: { x: number; y: number }) => {
    editing.choose(id);
    if (isReadOnly) return;
    const isOwn = map.lines.some((line) => line.id === id);
    const note = IS_NEW ? () => showNote(id, new DOMRect(at.x, at.y, 0, 0), true) : undefined;
    const entries = isOwn
      ? lineMenu(editing, id, at, note)
      : (mapSupport?.connectionMenu(id, at) ?? []);
    if (entries.length > 0) openMenu(at, entries);
  };

  const connectTo = (id: string, at: { x: number; y: number }) => {
    const from = connectingFrom && findBranch(map.root, connectingFrom);
    const to = findBranch(map.root, id);
    editing.connectFrom(null);
    if (!from || !to || from === to) return;
    const [source, target] = [targetOf(from, knowledge), targetOf(to, knowledge)];
    const isConcept = (one: typeof source) => one?.type === 'concept' && one.title !== null;
    const areConcepts = isConcept(source) && isConcept(target) && source?.id !== target?.id;
    if (!areConcepts || !source || !target || !mapSupport?.connect) {
      const line = editing.addLine(from.id, to.id);
      editing.choose(line);
      return editLine(editing, line, at);
    }
    if (map.hidesConnections) editing.toggleConnections();
    const connection = mapSupport.connect(source.id, target.id);
    if (!connection) return;
    editing.choose(connection);
    openMenu(at, mapSupport.connectionKinds(connection));
  };

  const remove = () => {
    if (chosenId) {
      if (map.lines.some(({ id }) => id === chosenId)) editing.removeLine(chosenId);
      else if (connectionsOn(map, knowledge).drawn.some(({ id }) => id === chosenId)) {
        mapSupport?.removeConnection(chosenId);
        editing.choose(null);
      }
    } else if (selectedId) editing.remove(selectedId);
  };

  const toggleFold = (id: string) => {
    focus();
    if (!isReadOnly) return editing.toggleFold(id);
    const next = new Set(turned);
    if (!next.delete(id)) next.add(id);
    setTurned(next);
  };

  /** To the nearest one in this direction, wherever it stands. What is far to the side counts less, and relatives more. */
  const goTo = (key: string) => {
    const from = placed.find(({ branch }) => branch.id === selectedId);
    if (!from) return editing.select(map.root.id);
    const isAcross = key === 'ArrowLeft' || key === 'ArrowRight';
    const sign = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
    const [next] = placed
      .flatMap((item) => {
        const dx = item.x + item.width / 2 - from.x - from.width / 2;
        const dy = item.y + item.height / 2 - from.y - from.height / 2;
        const ahead = sign * (isAcross ? dx : dy);
        if (item === from || ahead <= 6) return [];
        const isRelative =
          item.branch.id === from.parentId ||
          item.parentId === from.branch.id ||
          item.parentId === from.parentId;
        const aside = Math.abs(isAcross ? dy : dx);
        return [{ item, distance: ahead + 2.2 * aside - (isRelative ? 60 : 0) }];
      })
      .toSorted((a, b) => a.distance - b.distance);
    if (next) editing.select(next.item.branch.id);
  };

  /** Returns whether the key was for the map. */
  const press = (event: KeyboardEvent): boolean => {
    const { key } = event;
    const pressed = keyOf(event.nativeEvent);
    if (key === 'Escape') {
      if (connectingFrom) editing.connectFrom(null);
      else if (chosenId) editing.choose(null);
      else if (selectedId && !isReadOnly) editing.select(null);
      else if (!onPage) onClose();
      else return false;
      return true;
    }
    if (isReadOnly) return false;
    // A button that was clicked keeps the focus, but only these keys mean it.
    const isOnButton = (event.target as Element).closest('button, a') !== null;
    if (isOnButton && ['Enter', ' ', 'Tab'].includes(key)) return false;
    if (pressed === 'mod+z') editing.undo();
    else if (pressed === 'mod+shift+z' || pressed === 'mod+y') editing.redo();
    else if (pressed !== 'alt+n' && (event.ctrlKey || event.metaKey || event.altKey)) return false;
    else if (key.startsWith('Arrow')) goTo(key);
    else if (key === 'Tab') {
      // Back to what stands before the canvas.
      if (event.shiftKey) return false;
      editing.add(selectedId ?? map.root.id, 'child');
    } else if (key === 'Delete' || key === 'Backspace') {
      if (!event.repeat) remove();
    } else if (!selectedId) return false;
    else if (key === 'Enter') editing.add(selectedId, 'sibling');
    else if (key === 'F2') editing.write(selectedId);
    else if (key === ' ') editing.toggleFold(selectedId);
    else if (key === '@' && mapSupport) {
      const branch = findBranch(map.root, selectedId);
      const node = area.current?.querySelector(`[data-id="${selectedId}"]`);
      if (branch && node) linkBranch(branch, node);
    } else if (pressed === 'alt+n' && IS_NEW) {
      const node = area.current?.querySelector(`[data-id="${selectedId}"]`);
      if (node) showNote(selectedId, node, true);
    } else if (key.length === 1 || key === 'Process' || key === 'Dead') {
      // The key itself goes on into the field, so that every way of writing Vietnamese works.
      flushSync(() => editing.write(selectedId, ''));
      event.stopPropagation();
      return false;
    } else return false;
    return true;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (press(event)) {
      setPointing(false);
      event.preventDefault();
      event.stopPropagation();
    } else if (!isReadOnly && !KEYS_OF_APP.has(keyOf(event.nativeEvent))) event.stopPropagation();
  };
  const isInText = (event: ClipboardEvent) => (event.target as Element).matches('textarea, input');
  const onCopy = (event: ClipboardEvent, isCut: boolean) => {
    const branch = selectedId && findBranch(map.root, selectedId);
    if (isReadOnly || isInText(event) || !branch) return;
    event.preventDefault();
    copyBranchTo(event.clipboardData, withPresentTitles(map, knowledge), branch.id);
    if (isCut) editing.remove(branch.id);
  };
  const onPaste = (event: ClipboardEvent) => {
    if (isReadOnly || isInText(event)) return;
    const branches = readPasted(event.clipboardData);
    if (branches.length === 0) return;
    event.preventDefault();
    if (branches.reduce((sum, branch) => sum + branchesIn(branch).length, 0) > MOST_PASTED) {
      toast({
        title: 'Nothing was pasted',
        description: `Every line would become a branch, and these are more than ${MOST_PASTED}.`,
      });
      return;
    }
    editing.paste(branches, middle());
  };

  const selected = selectedId ? findBranch(map.root, selectedId) : undefined;
  const hasBar =
    selected && isPointing && !isReadOnly && !isWriting && !drag && !connectingFrom && !chosenId;
  const lines = { map: shown, placed, knowledge, colors: PAGE_COLORS };
  const activeId = isReadOnly ? null : selectedId;
  return (
    <div
      ref={area}
      role="application"
      aria-label="Mindmap"
      tabIndex={0}
      className="relative size-full bg-bg outline-none"
      onKeyDown={onKeyDown}
      onCopy={(event) => onCopy(event, false)}
      onCut={(event) => onCopy(event, true)}
      onPaste={onPaste}
      onDoubleClick={(event) => {
        if (isReadOnly || !isOnCanvas(event)) return;
        editing.addLoose(flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
      }}
    >
      <BranchActionsContext
        value={{
          editing,
          toggleFold,
          onRefer: mapSupport ? refer : null,
          onNote: showNote,
          onOpened: revealBeside,
          onWritten: focus,
        }}
      >
        <ReactFlow<BranchNode>
          className={`mindmap ${drag ? 'mindmap-moving' : ''} ${connectingFrom ? 'mindmap-connecting' : ''}`}
          nodes={nodes}
          edges={NO_EDGES}
          nodeTypes={nodeTypes}
          defaultViewport={onPage?.view}
          fitView={!onPage?.view}
          fitViewOptions={FIT}
          minZoom={0.1}
          maxZoom={3}
          zoomOnDoubleClick={false}
          nodesConnectable={false}
          nodesFocusable={false}
          elementsSelectable={false}
          deleteKeyCode={null}
          selectionKeyCode={null}
          panActivationKeyCode={null}
          disableKeyboardA11y
          nodeDragThreshold={4}
          onMoveEnd={(_, view) => onPage?.onView(view)}
          onPaneClick={() => {
            editing.connectFrom(null);
            editing.select(null);
            focus();
          }}
          onNodeClick={(event, { id }) => {
            if (writing?.id === id) return;
            const { link } = findBranch(shown.root, id) ?? {};
            if (isReadOnly || event.ctrlKey || event.metaKey) {
              if (link) onLink(link, isReadOnly ? event : NO_KEYS, id);
              return;
            }
            if (connectingFrom) connectTo(id, { x: event.clientX, y: event.clientY });
            else {
              editing.select(id);
              setPointing(true);
              focus();
            }
          }}
          onNodeDoubleClick={(_, { id }) => {
            if (!isReadOnly && !connectingFrom) editing.write(id);
          }}
          onNodeContextMenu={(event, { id }) => {
            // In an open text, it is the menu of the browser, for example to paste.
            if (writing?.id === id) return;
            event.preventDefault();
            const branch = findBranch(map.root, id);
            if (isReadOnly || !branch) return;
            editing.select(id);
            const at = { x: event.clientX, y: event.clientY };
            openMenu(at, branchMenu(editing, id, at, commandsFor(branch)));
          }}
          onNodeDragStart={(_, { id }) => {
            editing.finish();
            const now = editing.store.getState().map;
            const base = changeMap(now, (copy) => freeze(copy, lookOf(copy, knowledge)));
            const branch = findBranch(base.root, id);
            const item = placed.find((one) => one.branch.id === id);
            if (!branch || !item) return;
            const isRoot = branch === base.root;
            const movingIds = new Set(isRoot ? [id] : branchesIn(branch).map((one) => one.id));
            const from = { x: item.x, y: item.y };
            setDrag({ id, base, movingIds, from, dx: 0, dy: 0, targetId: null });
          }}
          onNodeDrag={(event, node) => {
            if (!drag || !('clientX' in event)) return;
            const at = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
            const target =
              drag.id === map.root.id
                ? undefined
                : placed.find(
                    ({ branch, x, y, width, height }) =>
                      !drag.movingIds.has(branch.id) &&
                      at.x >= x &&
                      at.x <= x + width &&
                      at.y >= y &&
                      at.y <= y + height,
                  );
            const { x, y } = drag.from;
            const [dx, dy] = [node.position.x - x, node.position.y - y];
            setDrag({ ...drag, dx, dy, targetId: target?.branch.id ?? null });
          }}
          onNodeDragStop={() => {
            setDrag(null);
            setPointing(true);
            if (!drag || (drag.dx === 0 && drag.dy === 0)) return;
            const target = placed.find(({ branch }) => branch.id === drag.targetId);
            const isLeft =
              target !== undefined && drag.from.x + drag.dx < target.x + target.width / 2;
            // Onto what it is below already: that is where it belongs, so it only gets another place.
            const above = branchesIn(map.root).find(({ children }) =>
              children.some(({ id, isLoose }) => id === drag.id && !isLoose),
            );
            editing.drop(drag.id, drag, above?.id === drag.targetId ? null : drag.targetId, isLeft);
          }}
        >
          {hasGrid && <Background gap={24} size={1.2} />}
          <ViewportPortal>
            <svg className="map-lines">
              <MapLines
                {...lines}
                activeId={activeId}
                chosenId={chosenId}
                onChoose={openConnection}
                onNote={showNote}
              />
            </svg>
            <svg className="map-lines map-lines-front">
              <ActiveLabels {...lines} activeId={activeId} chosenId={chosenId} />
            </svg>
          </ViewportPortal>
          {hasBar && (
            <BarBelow item={placed.find(({ branch }) => branch.id === selected.id)}>
              <BranchBar
                branch={selected}
                target={targetOf(selected, knowledge)}
                editing={editing}
                commands={commandsFor(selected)}
                support={mapSupport}
                onDone={focus}
                onCreated={(link) => {
                  editing.link(selected.id, link, titleFor(link));
                  goOn(selected.id, link);
                }}
              />
            </BarBelow>
          )}
        </ReactFlow>
      </BranchActionsContext>
      <MapToolbar
        editing={editing}
        isReadOnly={isReadOnly}
        hasConnections={mapSupport?.connect !== null}
        onDone={focus}
      />
    </div>
  );
}

const NO_EDGES: never[] = [];
/** Also of a concept that was created a moment ago. */
const titleFor = (link: string) => targetOf({ link }, useEntities.getState())?.title ?? '';
const NO_KEYS = { ctrlKey: false, metaKey: false };
const isOnCanvas = ({ target }: MouseEvent | PointerEvent) =>
  (target as Element).classList.contains('react-flow__pane');

/** Stays at the branch while the canvas moves, and inside of the canvas. */
function BarBelow({ item, children }: { item: PlacedBranch | undefined; children: ReactNode }) {
  const { x, y, zoom } = useViewport();
  if (!item) return null;
  const left = item.x * zoom + x;
  const top = item.y * zoom + y;
  const box = { left, top, right: left + item.width * zoom, bottom: top + item.height * zoom };
  return (
    <LinkBar box={box} label="Branch">
      {children}
    </LinkBar>
  );
}
