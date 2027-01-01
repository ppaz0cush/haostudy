import '@excalidraw/excalidraw/index.css';
import './excalidraw.css';
import {
  CaptureUpdateAction,
  Excalidraw,
  FONT_FAMILY,
  hashElementsVersion,
  MainMenu,
  restoreElements,
} from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { transact, useEntities } from '@/data';
import {
  conceptOfLink,
  isSame,
  makeConcept,
  noteOfElement,
  withNote,
  wordsOfElement,
  type DrawingContent,
  type SceneElement,
} from '@/domain';
import { routes } from '@/navigation';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { isEditable, keyOf } from '@/shared/shortcuts';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { Loading } from '@/shared/ui/feedback';
import type { DrawingEditorProps, ReadFile } from '../engine';
import { LinkBar } from '../LinkBar';
import { isTakenBackByCanvas } from '../say-undo';
import { ConceptButtons } from '../nodes/ConceptButtons';
import { openConceptPicker } from '../nodes/concept-picker';
import { showNoteOn } from '../nodes/note';
import { asOnCanvas, isChosen, pointElement, pointerOf } from './concept-links';
import { createDescriber, type DrawnSelection } from './selection';
import { createMadeConcepts } from './made-concepts';
import { byId, loadFile, readScene, toDraft } from './scene';
import { SignLayer } from './SignLayer';

/** Clean lines and a readable font instead of the sketched look. */
const STYLE = {
  currentItemRoughness: 0,
  currentItemFontFamily: FONT_FAMILY.Nunito,
  currentItemStrokeWidth: 1,
};

/** Those that can be loaded: one that cannot must not keep the rest from being edited. */
async function loadFiles({ files }: DrawingContent, readFile: ReadFile) {
  const loaded = await Promise.allSettled(
    Object.entries(files).map(([fileId, id]) => loadFile(fileId, id, readFile)),
  );
  return loaded.flatMap((file) => (file.status === 'fulfilled' ? [file.value] : []));
}

async function loadInitialData(content: DrawingContent, readFile: ReadFile) {
  const { elements, appState } = readScene(content);
  const files = await loadFiles(content, readFile);
  return {
    elements: asOnCanvas(elements),
    appState: { ...appState, ...STYLE },
    files: Object.fromEntries(files.map((file) => [file.id, file])),
    scrollToContent: true,
  };
}

/** A pasted image is on the canvas at once, and gets its content when that was read and made smaller. */
const isWaitingForImage = (element: ExcalidrawElement): boolean =>
  element.type === 'image' && !element.isDeleted && element.fileId === null;

/** Whether Esc has nothing left to do inside of the canvas, except for ending a selection. */
const isIdle = (state: AppState): boolean =>
  state.activeTool.type === 'selection' &&
  !state.editingTextElement &&
  !state.editingLinearElement &&
  !state.editingGroupId &&
  !state.multiElement &&
  !state.newElement &&
  !state.contextMenu &&
  !state.openDialog &&
  !state.openMenu &&
  !state.openPopup &&
  !state.openSidebar &&
  !state.croppingElementId;

type InitialData = Awaited<ReturnType<typeof loadInitialData>>;

/** What opens beside the canvas may have to be loaded first. */
const UNTIL_LAID_OUT = 1_500;
/** Between something that is revealed and the edge of the canvas. */
const MARGIN = 40;

/** The concept that an element points to, as long as that exists. */
const conceptIn = (element: SceneElement): string | null => {
  const id = conceptOfLink(pointerOf(element) ?? '');
  return id && useEntities.getState().concepts.has(id) ? id : null;
};

/** Something in `customData` stays, also when it says nothing: Excalidraw cannot take back a change to or from nothing at all. */
const noted = (element: ExcalidrawElement, note: string): ExcalidrawElement => {
  const next = withNote(element, note);
  return { ...next, customData: next.customData ?? {} };
};

const versionOf = (elements: readonly ExcalidrawElement[], color: string) =>
  `${hashElementsVersion(elements)} ${color}`;

/**
 * Loads everything before the canvas appears. Excalidraw could do that itself, but it lets the user draw meanwhile and then
 * replaces what he has drawn.
 */
export function ExcalidrawEditor(props: DrawingEditorProps) {
  const { content, readFile } = props;
  const { value, problem } = useLoaded(null, async () => ({
    content,
    data: await loadInitialData(content, readFile),
  }));
  if (problem) throw new Error(problem);
  return value ? (
    <Canvas {...props} initialData={value.data} loaded={value.content} />
  ) : (
    <Loading />
  );
}

function Canvas({
  initialData,
  loaded,
  content,
  readFile,
  theme,
  onChange,
  onBusy,
  onWriting,
  onClose,
  onLink,
  pageOf = null,
}: DrawingEditorProps & { initialData: InitialData; loaded: DrawingContent }) {
  const container = useRef<HTMLDivElement>(null);
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  /** Excalidraw also reports scrolling and selecting, which are not worth saving. */
  const known = useRef<string | null>(null);
  const isReceiving = useRef(false);
  const wasWriting = useRef(false);
  const [isLoaded, setLoaded] = useState(false);
  const shown = useRef(loaded);
  const [describeSelection] = useState(createDescriber);
  /** What is drawn and what is selected, for the signs and the bar. */
  const [drawn, setDrawn] = useState<ReadonlyMap<string, SceneElement>>(new Map());
  const [picked, setPicked] = useState<DrawnSelection | null>(null);
  const signs = useRef<SVGSVGElement>(null);
  const [made] = useState(createMadeConcepts);
  /** The place, what is selected and undo stay as they are. */
  const receive = useEffectEvent(async (next: DrawingContent) => {
    if (next === shown.current || !api.current) return;
    shown.current = next;
    const { elements, appState } = readScene(next);
    const color = appState?.viewBackgroundColor;
    isReceiving.current = true;
    api.current.updateScene({
      elements: restoreElements(asOnCanvas(elements), null),
      ...(color && { appState: { viewBackgroundColor: color } }),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    const files = await loadFiles(next, readFile);
    if (files.length > 0) api.current?.addFiles(files);
  });
  // What arrives while Excalidraw is still loading waits until then. Whatever is drawn on something older would replace it without a word, so no
  // key or click may come between knowing it and showing it.
  useLayoutEffect(() => {
    if (isLoaded) void receive(content);
  }, [content, isLoaded]);

  const focus = () =>
    container.current?.querySelector<HTMLElement>('.excalidraw-container')?.focus();
  const begin = useEffectEvent(focus);
  useEffect(() => {
    if (isLoaded) begin();
  }, [isLoaded]);

  const update = (
    ids: readonly string[],
    edit: (element: ExcalidrawElement) => ExcalidrawElement,
    captureUpdate: (typeof CaptureUpdateAction)[keyof typeof CaptureUpdateAction],
  ) => {
    const elements = api.current?.getSceneElementsIncludingDeleted().map((element) =>
      ids.includes(element.id)
        ? {
            ...edit(element),
            version: element.version + 1,
            versionNonce: Math.floor(Math.random() * 2 ** 31),
            updated: Date.now(),
          }
        : element,
    );
    if (elements) api.current?.updateScene({ elements, captureUpdate });
  };
  /**
   * What was moved with the arrow keys is no step yet, and Excalidraw leaves such elements out of the next one: neither could be undone. It finds them by a version that is
   * newer than the one of the last step.
   */
  const settle = (ids: readonly string[]) => {
    const elements = api.current?.getSceneElementsIncludingDeleted().map((element) => {
      if (!ids.includes(element.id)) return element;
      const copy = { ...element };
      (element as { version: number }).version = 0;
      return copy;
    });
    if (elements)
      api.current?.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  };
  /** One step for undo. */
  const change = (
    ids: readonly string[],
    edit: (element: ExcalidrawElement) => ExcalidrawElement,
  ) => {
    // Undo needs something to go back to (`noted`).
    const isNew = drawn.get(ids[0] ?? '')?.customData === undefined;
    if (isNew) {
      update(
        ids,
        (element) => ({ ...element, customData: element.customData ?? {} }),
        CaptureUpdateAction.NEVER,
      );
    }
    settle(ids);
    update(ids, edit, CaptureUpdateAction.IMMEDIATELY);
  };
  /** Moves the canvas only as far as needed to show an element, once something beside it has taken its room. */
  const reveal = (elementId: string) => {
    const canvas = container.current;
    if (!canvas) return;
    const show = () => {
      const element = api.current?.getSceneElements().find(({ id }) => id === elementId);
      if (!element || !api.current) return;
      const { scrollX, zoom } = api.current.getAppState();
      const left = (element.x + scrollX) * zoom.value - MARGIN;
      const right = (element.x + element.width + scrollX) * zoom.value + MARGIN;
      // Of something very wide, the beginning.
      const distance = Math.min(right - canvas.clientWidth, Math.max(0, left));
      if (distance > 0) {
        api.current.updateScene({ appState: { scrollX: scrollX - distance / zoom.value } });
      }
    };
    const observer = new ResizeObserver(show);
    observer.observe(canvas);
    setTimeout(() => observer.disconnect(), UNTIL_LAID_OUT);
  };

  /** Of several things, those of one group are one: its first shape with words speaks for it. */
  const target = ((): SceneElement | undefined => {
    const elements = (picked?.ids ?? []).flatMap((id) => drawn.get(id) ?? []);
    const [first] = elements;
    if (elements.length < 2) return first;
    const group = first?.groupIds.at(-1);
    return group && elements.every(({ groupIds }) => groupIds.includes(group))
      ? (elements.find((one) => pointerOf(one) ?? wordsOfElement(one, drawn)) ?? first)
      : undefined;
  })();
  const point = (id: string, conceptId: string | null) => {
    change([id], (element) => pointElement(element, conceptId && routes.concept(conceptId), true));
  };
  /** Its page begins with the note. */
  const asMade = (link: string) => (element: ExcalidrawElement) =>
    noted(pointElement(element, link), '');
  const makeItConcept = (id: string, given: { title?: string; note?: string } = {}) => {
    const element = drawn.get(id);
    if (!element || !pageOf) return;
    const text = given.title ?? wordsOfElement(element, drawn);
    if (!text.trim()) return;
    const note = given.note ?? noteOfElement(element);
    const link = transact(
      { label: 'Make a concept', isPossible: isTakenBackByCanvas },
      (tx, contents) => {
        const { document, link: address } = makeConcept(tx, { text, note, pageOf });
        if (document) contents.addText(document);
        return address;
      },
    );
    change([id], asMade(link));
    made.add(id, link, noteOfElement(element));
  };
  const choosePointer = (id: string, anchor: PopupAnchor) => {
    const element = drawn.get(id);
    if (!element) return;
    openConceptPicker(anchor, {
      words: wordsOfElement(element, drawn),
      onChosen: (conceptId) => {
        point(id, conceptId);
        focus();
      },
      onNew: (title) => {
        makeItConcept(id, { title });
        focus();
      },
    });
  };
  const showNote = (id: string, anchor: Element, isWriting: boolean) => {
    const element = drawn.get(id);
    if (!element) return;
    const words = wordsOfElement(element, drawn);
    const isText = pageOf && words.trim() && !conceptIn(element);
    showNoteOn(words, {
      anchor,
      isWriting,
      value: noteOfElement(element),
      onChange: (note) => change([id], (one) => noted(one, note)),
      ...(isText && { onMakeConcept: (note) => makeItConcept(id, { note }) }),
    });
  };

  return (
    <div
      ref={container}
      role="presentation"
      className="relative size-full"
      onKeyDownCapture={(event) => {
        const state = api.current?.getAppState();
        const key = keyOf(event.nativeEvent);
        const hasSelection = Object.values(state?.selectedElementIds ?? {}).some(Boolean);
        if (!isEditable(event.target)) {
          const isPointer = event.key === '@' || (key === 'mod+k' && target !== undefined);
          const anchor = container.current?.querySelector('[role="toolbar"][aria-label="Shape"]');
          if (target && anchor && (isPointer || key === 'm')) {
            // The canvas has other plans with these keys, such as asking for an address.
            event.preventDefault();
            event.stopPropagation();
            if (isPointer) choosePointer(target.id, anchor);
            else showNote(target.id, anchor, true);
            return;
          }
        }
        if (event.key !== 'Escape' || !state || !isIdle(state)) return;
        if (hasSelection) {
          event.stopPropagation();
          // Excalidraw keeps the selection, and then Esc would never lead back to the text.
          const appState = { selectedElementIds: {}, selectedGroupIds: {} };
          api.current?.updateScene({ appState });
        } else {
          event.stopPropagation();
          onClose();
        }
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <Excalidraw
        initialData={initialData}
        excalidrawAPI={(instance) => {
          api.current = instance;
        }}
        theme={theme}
        langCode="en"
        autoFocus
        // The page of a concept can be open beside it.
        handleKeyboardGlobally={false}
        aiEnabled={false}
        // A link stays a text. Otherwise the drawing would load the website that it leads to.
        validateEmbeddable={false}
        UIOptions={{
          canvasActions: {
            loadScene: false,
            saveToActiveFile: false,
            export: false,
            toggleTheme: false,
          },
        }}
        onPaste={({ elements = [] }) => {
          const pasted = asOnCanvas(elements);
          for (const [at, element] of pasted.entries()) {
            (elements as ExcalidrawElement[])[at] = element;
          }
          return true;
        }}
        onLinkOpen={(element, event) => {
          event.preventDefault();
          if (element.link) onLink(element.link, event.detail.nativeEvent);
        }}
        onChange={(elements, state, files) => {
          if (state.isLoading) return;
          // The button is hidden, but the pen can still be chosen with the keyboard.
          if (state.activeTool.type === 'freedraw') {
            api.current?.setActiveTool({ type: 'selection' });
          }
          const version = versionOf(elements, state.viewBackgroundColor);
          const { scrollX, scrollY, zoom } = state;
          if (signs.current) {
            const [x, y] = [scrollX * zoom.value, scrollY * zoom.value];
            signs.current.style.transform = `translate(${x}px, ${y}px) scale(${zoom.value})`;
          }
          if (version !== known.current) {
            setDrawn(byId(elements.filter(({ isDeleted }) => !isDeleted)));
          }
          const next = describeSelection(elements, state, version);
          setPicked((before) => (isSame(next, before) ? before : next));
          const isNew = known.current !== null && !isReceiving.current;
          isReceiving.current = false;
          if (version !== known.current) {
            const all = byId(elements);
            const restored = made.follow((id) => {
              const element = all.get(id);
              return element && { pointer: pointerOf(element), isChosen: isChosen(element) };
            }, isNew);
            for (const { elementId, link, note } of restored) {
              const edit = link
                ? asMade(link)
                : (one: ExcalidrawElement) => noted(pointElement(one, null), note);
              queueMicrotask(() => update([elementId], edit, CaptureUpdateAction.NEVER));
            }
          }
          if (version !== known.current) {
            known.current = version;
            setLoaded(true);
            if (isNew) onChange(() => toDraft(elements, state, files));
            onBusy(elements.some(isWaitingForImage));
          }
          const isWriting = state.editingTextElement !== null;
          if (isWriting === wasWriting.current) return;
          wasWriting.current = isWriting;
          onWriting(isWriting);
        }}
      >
        <MainMenu>
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.DefaultItems.Help />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
      </Excalidraw>
      <SignLayer ref={signs} elements={drawn} onNote={showNote} onOpened={reveal} />
      {picked && target && (
        <LinkBar box={picked.box} label="Shape">
          <ConceptButtons
            words={wordsOfElement(target, drawn)}
            conceptId={conceptIn(target)}
            isPointing={pointerOf(target) !== null}
            hasNote={noteOfElement(target) !== ''}
            // The next key, such as Ctrl+Z, is for the canvas again.
            onMakeConcept={
              pageOf
                ? () => {
                    makeItConcept(target.id);
                    focus();
                  }
                : null
            }
            onPoint={(anchor) => choosePointer(target.id, anchor)}
            onTakeOff={() => {
              point(target.id, null);
              focus();
            }}
            onNote={(anchor) => showNote(target.id, anchor, true)}
          />
        </LinkBar>
      )}
    </div>
  );
}
