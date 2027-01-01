import { ChevronDown, ChevronUp, ExternalLink, Maximize2, X } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useNavigate } from 'react-router';
import { ConceptPanel as OldConceptPanel } from '@/features/knowledge';
import {
  openTab,
  peekHref,
  usePeek,
  usePeekList,
  type PassageTarget,
  type PeekTarget,
} from '@/navigation';
import { IS_NEW } from '@/shared/config/space';
import { UI } from '@/shared/config/ui-config';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary';
import { Loading } from '@/shared/ui/feedback';
import { ResizeHandle } from '@/shared/ui/ResizeHandle';
import { useShell } from './shell-store';

const QuestionPanel = lazy(() =>
  import('@/features/questions').then((module) => ({ default: module.QuestionPanel })),
);

const NewConceptPanel = lazy(() =>
  import('@/features/concepts/pages').then((module) => ({ default: module.ConceptPanel })),
);
const ConceptPanel = IS_NEW ? NewConceptPanel : OldConceptPanel;

/** Shows a concept or question next to the current page, which keeps its state. */
export function PeekPanel() {
  const { target, passage } = usePeek();
  return target && <OpenPanel target={target} passage={passage} />;
}

function OpenPanel({ target, passage }: { target: PeekTarget; passage: PassageTarget | null }) {
  const { open, close } = usePeek();
  const navigate = useNavigate();
  const width = useShell((state) => state.peekWidth);
  const list = usePeekList();
  const position = list.type === target.type ? list.ids.indexOf(target.id) : -1;
  const previous = list.ids[position - 1];
  const next = position >= 0 ? list.ids[position + 1] : undefined;

  const show = (id: string | undefined) => id && open({ type: target.type, id }, { replace: true });
  const expand = () => void navigate(peekHref(target));
  useShortcut(SHORTCUTS.closePanel.keys, close);
  useShortcut(SHORTCUTS.previousItem.keys, () => show(previous), { inInputs: true });
  useShortcut(SHORTCUTS.nextItem.keys, () => show(next), { inInputs: true });
  useShortcut(SHORTCUTS.expandPanel.keys, expand, { inInputs: true });

  return (
    <aside
      data-panel
      aria-label={target.type === 'concept' ? 'Concept' : 'Question'}
      style={{ width }}
      className="relative flex max-w-[70vw] shrink-0 flex-col border-l border-line bg-bg"
    >
      <ResizeHandle
        label="Resize panel"
        edge="left"
        width={width}
        min={UI.peekPanel.min}
        max={UI.peekPanel.max}
        defaultWidth={UI.peekPanel.width}
        onResize={(peekWidth) => useShell.setState({ peekWidth })}
      />
      <header className="flex h-11 shrink-0 items-center gap-0.5 px-2.5">
        <IconButton
          icon={Maximize2}
          label="Open as full page"
          shortcut={SHORTCUTS.expandPanel.keys}
          onClick={expand}
        />
        <IconButton
          icon={ExternalLink}
          label="Open in new tab"
          onClick={() => openTab(peekHref(target))}
        />
        {position >= 0 && (
          <>
            <span className="mx-1 h-4 w-px bg-line" />
            <IconButton
              icon={ChevronUp}
              label="Previous"
              shortcut={SHORTCUTS.previousItem.keys}
              disabled={!previous}
              onClick={() => show(previous)}
            />
            <IconButton
              icon={ChevronDown}
              label="Next"
              shortcut={SHORTCUTS.nextItem.keys}
              disabled={!next}
              onClick={() => show(next)}
            />
            <span className="ml-1 text-xs text-fg-faint tabular-nums">
              {position + 1} / {list.ids.length}
            </span>
          </>
        )}
        <IconButton
          icon={X}
          label="Close panel"
          shortcut={SHORTCUTS.closePanel.keys}
          onClick={close}
          className="ml-auto"
        />
      </header>
      <div key={`${target.type}:${target.id}`} className="min-h-0 flex-1 overflow-y-auto pt-1">
        <ErrorBoundary onClose={close}>
          <Suspense fallback={<Loading />}>
            {target.type === 'concept' ? (
              <ConceptPanel conceptId={target.id} passage={passage} />
            ) : (
              <QuestionPanel questionId={target.id} passage={passage} />
            )}
          </Suspense>
        </ErrorBoundary>
      </div>
    </aside>
  );
}
