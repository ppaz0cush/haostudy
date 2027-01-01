import { ArrowUpRight, Ellipsis, EyeOff, Link2, MessageSquareText, Trash2, Unlink } from 'lucide-react';
import { onOneLine, type GraphNode } from '@/domain';
import { openConcept } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { lineKindMenu } from '../nodes/lines';
import { existingConcept, type Knowledge, type ShownArrow } from './knowledge';
import { alignEntry, arrangeEntry, arrowMenu, looksMenu, selectionMenu, type MenuContext } from './menus';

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
  const { id, note } = node;
  const conceptId = existingConcept(node, knowledge);
  const title = knowledge.concepts.get(conceptId ?? '')?.title;
  return (
    <>
      {conceptId ? (
        <Button
          size="sm"
          variant="ghost"
          icon={ArrowUpRight}
          className="min-w-0 shrink"
          onClick={() => openConcept(conceptId)}
        >
          <span className="max-w-56 truncate">
            {node.isNamed || title === undefined ? 'Open' : onOneLine(title)}
          </span>
        </Button>
      ) : (
        commands.canMakeConcepts && (
          <Button
            size="sm"
            variant="ghost"
            disabled={!node.text.trim()}
            onClick={() => commands.makeConcepts([id])}
          >
            Make it a concept
          </Button>
        )
      )}
      <IconButton
        size="sm"
        icon={Link2}
        label={conceptId ? 'Point to another concept' : 'Point to a concept'}
        shortcut="@"
        onClick={({ currentTarget }) => commands.choosePointer(id, currentTarget)}
      />
      {node.link && (
        <IconButton
          size="sm"
          icon={Unlink}
          label="Take off the concept"
          onClick={() => commands.takeOff(id)}
        />
      )}
      <IconButton
        size="sm"
        icon={MessageSquareText}
        label={note ? 'Edit note' : 'Add a note'}
        shortcut="m"
        onClick={({ currentTarget }) => commands.showNote(id, currentTarget, true)}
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
