import { ArrowUpRight, Link2, MessageSquareText, Unlink } from 'lucide-react';
import { useEntities } from '@/data';
import { onOneLine, type Id } from '@/domain';
import { openConcept } from '@/navigation';
import { Button, IconButton } from '@/shared/ui/Button';

interface ConceptButtonsProps {
  /** What is written on it. */
  words: string;
  /** The concept that it points to, as long as that exists. */
  conceptId: Id | null;
  /** Whether it points to something, also when that is gone. */
  isPointing: boolean;
  hasNote: boolean;
  /** Null when nobody knows on whose page the drawing is. */
  onMakeConcept: (() => void) | null;
  onPoint: (anchor: Element) => void;
  onTakeOff: () => void;
  onNote: (anchor: Element) => void;
  noteKey?: string;
}

/** What every node can be and have, whichever kind of drawing it is on. */
export function ConceptButtons({
  words,
  conceptId,
  isPointing,
  hasNote,
  onMakeConcept,
  onPoint,
  onTakeOff,
  onNote,
  noteKey = 'm',
}: ConceptButtonsProps) {
  const title = useEntities((state) => state.concepts.get(conceptId ?? '')?.title);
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
            {title === undefined || title === words ? 'Open' : onOneLine(title)}
          </span>
        </Button>
      ) : (
        onMakeConcept && (
          <Button size="sm" variant="ghost" disabled={!words.trim()} onClick={onMakeConcept}>
            Make it a concept
          </Button>
        )
      )}
      <IconButton
        size="sm"
        icon={Link2}
        label={conceptId ? 'Point to another concept' : 'Point to a concept'}
        shortcut="@"
        onClick={({ currentTarget }) => onPoint(currentTarget)}
      />
      {isPointing && (
        <IconButton size="sm" icon={Unlink} label="Take off the concept" onClick={onTakeOff} />
      )}
      <IconButton
        size="sm"
        icon={MessageSquareText}
        label={hasNote ? 'Edit note' : 'Add a note'}
        shortcut={noteKey}
        onClick={({ currentTarget }) => onNote(currentTarget)}
      />
    </>
  );
}
