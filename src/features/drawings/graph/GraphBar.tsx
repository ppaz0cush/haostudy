import { Ellipsis, EyeOff, MessageSquareText, Trash2 } from 'lucide-react';
import { onOneLine, type GraphNode } from '@/domain';
import { plural } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { ConceptButtons } from '../nodes/ConceptButtons';
import { lineKindMenu } from '../nodes/lines';
import { existingConcept, wordsOf, type Knowledge, type ShownArrow } from './knowledge';
import {
  alignEntry,
  arrangeEntry,
  arrowMenu,
  looksMenu,
  selectionMenu,
  type MenuContext,
} from './menus';

/** Below one node that is selected: what it is, and what it can become. */
export function NodeBar({
  node,
  knowledge,
  context,
  onMore,
}: {
  node: GraphNode;
  knowledge: Knowledge;
  context: MenuContext;
  onMore: (anchor: Element) => void;
}) {
  const { commands } = context;
  const { id } = node;
  return (
    <>
      <ConceptButtons
        words={wordsOf(node, knowledge)}
        conceptId={existingConcept(node, knowledge)}
        isPointing={node.link !== undefined}
        hasNote={node.note !== undefined}
        onMakeConcept={commands.canMakeConcepts ? () => commands.makeConcepts([id]) : null}
        onPoint={(anchor) => commands.choosePointer(id, anchor)}
        onTakeOff={() => commands.takeOff(id)}
        onNote={(anchor) => commands.showNote(id, anchor, true)}
      />
      <LooksButtons ids={[id]} context={context} />
      <MoreButton onOpen={onMore} />
    </>
  );
}

/** Below several things. */
export function SelectionBar({ ids, context }: { ids: readonly string[]; context: MenuContext }) {
  const [align, arrange] = [alignEntry(context, ids), arrangeEntry(context, ids)];
  return (
    <>
      <span className="px-1.5 text-xs text-fg-muted">{plural(ids.length, 'thing')}</span>
      {[align, arrange].map(({ label, icon, items }) => (
        <IconButton
          key={label}
          size="sm"
          icon={icon!}
          label={label}
          onClick={({ currentTarget }) => openMenu(currentTarget, items)}
        />
      ))}
      <LooksButtons ids={ids} context={context} />
      <MoreButton onOpen={(anchor) => openMenu(anchor, selectionMenu(ids, context))} />
    </>
  );
}

/** At an arrow or a line. */
export function ArrowBar({ arrow, context }: { arrow: ShownArrow; context: MenuContext }) {
  const { commands } = context;
  const { id, isDrawn, words, note } = arrow;
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="min-w-0 shrink"
        title={isDrawn ? 'Only drawn here' : 'A line between two concepts'}
        onClick={({ currentTarget }) =>
          openMenu(
            currentTarget,
            isDrawn ? arrowMenu(id, currentTarget, context) : lineKindMenu(id, currentTarget),
          )
        }
      >
        <span className="max-w-56 truncate">{onOneLine(words) || 'Words…'}</span>
      </Button>
      <IconButton
        size="sm"
        icon={MessageSquareText}
        label={note ? 'Edit note' : 'Add a note'}
        shortcut="m"
        onClick={({ currentTarget }) => commands.showNote(id, currentTarget, true)}
      />
      {!isDrawn && (
        <IconButton
          size="sm"
          icon={EyeOff}
          label="Hide here"
          onClick={() => commands.hideLine(id)}
        />
      )}
      <IconButton
        size="sm"
        icon={Trash2}
        label={isDrawn ? 'Delete arrow' : 'Delete line everywhere'}
        shortcut="delete"
        onClick={() => commands.removeArrow(id)}
      />
      <MoreButton onOpen={(anchor) => openMenu(anchor, arrowMenu(id, anchor, context))} />
    </>
  );
}

const LooksButtons = ({ ids, context }: { ids: readonly string[]; context: MenuContext }) =>
  looksMenu(ids, context).map(
    (entry) =>
      entry.type === 'submenu' && (
        <IconButton
          key={entry.label}
          size="sm"
          icon={entry.icon!}
          label={entry.label}
          onClick={({ currentTarget }) => openMenu(currentTarget, entry.items)}
        />
      ),
  );

const MoreButton = ({ onOpen }: { onOpen: (anchor: Element) => void }) => (
  <IconButton
    size="sm"
    icon={Ellipsis}
    label="More"
    onClick={({ currentTarget }) => onOpen(currentTarget)}
  />
);
