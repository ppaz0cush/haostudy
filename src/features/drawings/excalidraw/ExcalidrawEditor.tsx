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
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import { isSame, linkedItem, type DrawingContent } from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { isEditable, keyOf } from '@/shared/shortcuts';
import { Loading } from '@/shared/ui/feedback';
import type {
  DrawingEditorProps,
  DrawingView,
  DrawnSelection,
  ReadFile,
  TakenShapes,
} from '../engine';
import { createDescriber, elementAt, nameLinks } from './links';
import { isNaming } from '../drawing-session';
import { keepPastedLinks } from '../pasted-links';
import { loadFile, readScene, toDraft } from './scene';
import { asNew, take } from './taken';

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

async function loadInitialData(
  content: DrawingContent,
  readFile: ReadFile,
  view: DrawingView | undefined,
) {
  const { elements, appState } = readScene(content);
  const files = await loadFiles(content, readFile);
  const place = view && { scrollX: view.x, scrollY: view.y, zoom: { value: view.zoom as Zoom } };
  return {
    elements,
    appState: { ...appState, ...STYLE, ...place },
    files: Object.fromEntries(files.map((file) => [file.id, file])),
    scrollToContent: !view,
  };
}
type Zoom = AppState['zoom']['value'];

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

/** On a page, these do the same as everywhere else in the app. All others belong to the canvas while it has the focus. */
const KEYS_OF_APP: ReadonlySet<string> = new Set([
  'mod+k',
  'mod+s',
  'mod+\\',
  'alt+arrowup',
  'alt+arrowdown',
]);
/** Back and forward, except where the canvas goes from one selected shape to the next with them. */
const KEYS_OF_APP_OR_SHAPES: ReadonlySet<string> = new Set(['alt+arrowleft', 'alt+arrowright']);
/** What opens beside the canvas may have to be loaded first. */
const UNTIL_LAID_OUT = 1_500;
/** Whoever moves the pointer further than this while pressing it moves the canvas. */
const CLICK = 5;
/** Between something that is revealed and the edge of the canvas. */
const MARGIN = 40;

const versionOf = (elements: readonly ExcalidrawElement[], color: string) =>
  `${hashElementsVersion(elements)} ${color}`;

/**
 * Loads everything before the canvas appears. Excalidraw could do that itself, but it lets the user draw meanwhile and then
 * replaces what he has drawn.
 */
export function ExcalidrawEditor(props: DrawingEditorProps) {
  const { content, readFile, onPage } = props;
  const { value, problem } = useLoaded(null, async () => ({
    content,
    data: await loadInitialData(content, readFile, onPage?.view),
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
  onPage,
}: DrawingEditorProps & { initialData: InitialData; loaded: DrawingContent }) {
  const container = useRef<HTMLDivElement>(null);
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  /** Excalidraw also reports scrolling and selecting, which are not worth saving. */
  const known = useRef<string | null>(null);
  const isReceiving = useRef(false);
  const wasWriting = useRef(false);
  const [isLoaded, setLoaded] = useState(false);
  const shown = useRef(loaded);
  const selection = useRef<DrawnSelection | null>(null);
  const [describeSelection] = useState(createDescriber);
  const seen = useRef<DrawingView | null>(null);
  /** Whether the key that is pressed goes on to the app. */
  const isForApp = useRef(false);
  /** Where a click began that may open a link. */
  const pressed = useRef<{ x: number; y: number } | null>(null);
  const isLooking = onPage?.isReadOnly ?? false;
  const findAt = (event: PointerEvent) =>
    isLooking && api.current && (event.target as Element).matches('canvas.interactive')
      ? elementAt(event, api.current.getSceneElements(), api.current.getAppState())
      : undefined;

  /** The place, what is selected and undo stay as they are. */
  const receive = useEffectEvent(async (next: DrawingContent) => {
    if (next === shown.current || !api.current) return;
    shown.current = next;
    const { elements, appState } = readScene(next);
    const color = appState?.viewBackgroundColor;
    isReceiving.current = true;
    api.current.updateScene({
      elements: restoreElements(elements, null),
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

  /** A diagram that only appears beside a text does not take the cursor out of it. */
  const [takesFocus] = useState(
    () => !onPage || !(onPage.isReadOnly ? isEditable(document.activeElement) : isNaming()),
  );
  const focusId = onPage?.focusId ?? null;
  useEffect(() => {
    if (!focusId || !isLoaded) return;
    const found = api.current
      ?.getSceneElements()
      .filter(({ id, link }) => id === focusId || (link && linkedItem(link)?.id === focusId));
    if (!found?.length) return;
    // The address names this very shape, so it is marked. Shapes that lead to something are only shown.
    if (found.some(({ id }) => id === focusId)) {
      api.current?.updateScene({
        appState: { selectedElementIds: { [focusId]: true } },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    }
    api.current?.scrollToContent(found, { animate: true, duration: 260 });
  }, [focusId, isLoaded]);

  const arriving = isLooking ? null : (onPage?.arriving ?? null);
  const add = useEffectEvent((shapes: TakenShapes) => {
    if (!api.current) return;
    const { elements, files } = asNew(shapes);
    api.current.addFiles(Object.values(files));
    const chosen = elements.filter(
      (element) => element.type !== 'text' || element.containerId === null,
    );
    api.current.updateScene({
      elements: [...api.current.getSceneElementsIncludingDeleted(), ...elements],
      appState: { selectedElementIds: Object.fromEntries(chosen.map(({ id }) => [id, true])) },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    api.current.scrollToContent(elements, { animate: true, duration: 260 });
    onPage?.onArrived?.();
  });
  useEffect(() => {
    if (arriving && isLoaded) add(arriving);
  }, [arriving, isLoaded]);

  const nameOf = useEffectEvent((link: string) => onPage?.nameOfLink(link) ?? null);
  const isOnPage = onPage !== undefined;
  useEffect(() => (isOnPage ? nameLinks((link) => nameOf(link)) : undefined), [isOnPage]);

  useImperativeHandle(onPage?.handle, () => ({
    setLink(ids, link) {
      const changed = api.current?.getSceneElementsIncludingDeleted().map((element) =>
        ids.includes(element.id)
          ? {
              ...element,
              link,
              version: element.version + 1,
              versionNonce: Math.floor(Math.random() * 2 ** 31),
              updated: Date.now(),
            }
          : element,
      );
      if (!changed) return;
      api.current?.updateScene({
        elements: changed,
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    },
    reveal(elementId) {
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
    },
    take: (ids) => api.current && take(api.current.getSceneElements(), api.current.getFiles(), ids),
    focus: () => container.current?.querySelector<HTMLElement>('.excalidraw-container')?.focus(),
  }));

  return (
    <div
      ref={container}
      role="presentation"
      className="size-full"
      onPointerDownCapture={({ button, isPrimary, clientX, clientY }) => {
        // A second finger zooms.
        pressed.current = button === 0 && isPrimary ? { x: clientX, y: clientY } : null;
      }}
      onPointerUpCapture={(event) => {
        const from = pressed.current;
        pressed.current = null;
        if (!from || Math.hypot(event.clientX - from.x, event.clientY - from.y) > CLICK) return;
        const found = findAt(event);
        if (found?.link) onLink(found.link, event, found.id);
      }}
      onPointerMoveCapture={(event) => {
        event.currentTarget.toggleAttribute('data-over-link', Boolean(findAt(event)?.link));
      }}
      onKeyDownCapture={(event) => {
        const state = api.current?.getAppState();
        const key = keyOf(event.nativeEvent);
        const hasSelection = Object.values(state?.selectedElementIds ?? {}).some(Boolean);
        isForApp.current =
          !onPage ||
          onPage.isReadOnly ||
          KEYS_OF_APP.has(key) ||
          (KEYS_OF_APP_OR_SHAPES.has(key) && !hasSelection);
        if (event.key !== 'Escape' || !state || !isIdle(state)) return;
        if (hasSelection) {
          event.stopPropagation();
          // Excalidraw keeps the selection, and then Esc would never lead back to the text.
          const appState = { selectedElementIds: {}, selectedGroupIds: {} };
          api.current?.updateScene({ appState });
        } else if (onPage) isForApp.current = true;
        else {
          event.stopPropagation();
          onClose();
        }
      }}
      onKeyDown={(event) => {
        if (!isForApp.current) event.stopPropagation();
      }}
    >
      <Excalidraw
        initialData={initialData}
        excalidrawAPI={(instance) => {
          api.current = instance;
        }}
        theme={theme}
        langCode="en"
        autoFocus={takesFocus}
        handleKeyboardGlobally={!onPage}
        {...(onPage && { viewModeEnabled: onPage.isReadOnly })}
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
        onPaste={async ({ elements = [] }) => {
          const links = new Set(elements.flatMap(({ link }) => link ?? []));
          if (links.size === 0) return true;
          const next = await (onPage?.onPasteLinks ?? keepPastedLinks)([...links]);
          for (const [at, element] of elements.entries()) {
            if (!element.link) continue;
            (elements as ExcalidrawElement[])[at] = {
              ...element,
              link: next.get(element.link) ?? null,
            };
          }
          return true;
        }}
        onLinkOpen={(element, event) => {
          event.preventDefault();
          // Whoever only looks has opened it above already.
          if (element.link && !isLooking)
            onLink(element.link, event.detail.nativeEvent, element.id);
        }}
        onChange={(elements, state, files) => {
          if (state.isLoading) return;
          // The button is hidden, but the pen can still be chosen with the keyboard.
          if (state.activeTool.type === 'freedraw') {
            api.current?.setActiveTool({ type: 'selection' });
          }
          const version = versionOf(elements, state.viewBackgroundColor);
          if (onPage) {
            const { scrollX: x, scrollY: y, zoom } = state;
            const place = { x, y, zoom: zoom.value };
            if (!isSame(place, seen.current)) {
              seen.current = place;
              onPage.onView(place);
            }
            const selected = describeSelection(elements, state, version);
            if (!isSame(selected, selection.current)) {
              selection.current = selected;
              onPage.onSelect(selected);
            }
          }
          const isNew = known.current !== null && !isReceiving.current;
          isReceiving.current = false;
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
          {!onPage?.isReadOnly && <MainMenu.DefaultItems.ClearCanvas />}
          <MainMenu.DefaultItems.Help />
          {!onPage?.isReadOnly && (
            <>
              <MainMenu.Separator />
              <MainMenu.DefaultItems.ChangeCanvasBackground />
            </>
          )}
        </MainMenu>
      </Excalidraw>
    </div>
  );
}
