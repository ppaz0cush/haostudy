import '@excalidraw/excalidraw/index.css';
import './excalidraw.css';
import { Excalidraw, FONT_FAMILY, hashElementsVersion, MainMenu } from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { useRef } from 'react';
import type { DrawingContent } from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { Loading } from '@/shared/ui/feedback';
import type { DrawingEditorProps, ReadFile } from '../engine';
import { loadFile, readScene, toDraft } from './scene';

/** Clean lines and a readable font instead of the sketched look. */
const STYLE = {
  currentItemRoughness: 0,
  currentItemFontFamily: FONT_FAMILY.Nunito,
  currentItemStrokeWidth: 1,
};

async function loadInitialData(content: DrawingContent, readFile: ReadFile) {
  const { elements, appState } = readScene(content);
  // A file that cannot be loaded must not keep the rest from being edited.
  const files = await Promise.allSettled(
    Object.entries(content.files).map(([fileId, id]) => loadFile(fileId, id, readFile)),
  );
  return {
    elements,
    appState: { ...appState, ...STYLE },
    files: Object.fromEntries(
      files.flatMap((file) => (file.status === 'fulfilled' ? [[file.value.id, file.value]] : [])),
    ),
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

/**
 * Loads everything before the canvas appears. Excalidraw could do that itself, but it lets the user draw meanwhile and then
 * replaces what he has drawn.
 */
export function ExcalidrawEditor({ content, readFile, ...others }: DrawingEditorProps) {
  const { value, problem } = useLoaded(null, () => loadInitialData(content, readFile));
  if (problem) throw new Error(problem);
  return value ? <Canvas initialData={value} {...others} /> : <Loading />;
}

function Canvas({
  initialData,
  theme,
  onChange,
  onBusy,
  onClose,
}: Omit<DrawingEditorProps, 'content' | 'readFile'> & { initialData: InitialData }) {
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  /** Excalidraw also reports scrolling and selecting, which are not worth saving. */
  const known = useRef<string | null>(null);

  return (
    <div
      className="size-full"
      onKeyDownCapture={(event) => {
        const state = api.current?.getAppState();
        if (event.key !== 'Escape' || !state || !isIdle(state)) return;
        event.stopPropagation();
        if (Object.values(state.selectedElementIds).some(Boolean)) {
          // Excalidraw keeps the selection, and then Esc would never lead back to the text.
          const appState = { selectedElementIds: {}, selectedGroupIds: {} };
          api.current?.updateScene({ appState });
        } else onClose();
      }}
    >
      <Excalidraw
        initialData={initialData}
        excalidrawAPI={(instance) => {
          api.current = instance;
        }}
        theme={theme}
        langCode="en"
        autoFocus
        handleKeyboardGlobally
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
        onChange={(elements, state, files) => {
          if (state.isLoading) return;
          // The button is hidden, but the pen can still be chosen with the keyboard.
          if (state.activeTool.type === 'freedraw') {
            api.current?.setActiveTool({ type: 'selection' });
          }
          const version = `${hashElementsVersion(elements)} ${state.viewBackgroundColor}`;
          const isInitial = known.current === null;
          if (version === known.current) return;
          known.current = version;
          if (!isInitial) onChange(() => toDraft(elements, state, files));
          onBusy(elements.some(isWaitingForImage));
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
    </div>
  );
}
