import { useEffect } from 'react';
import { takeNumberedNames, useNumberedNames } from '@/data';
import { firstLine, type NumberedName } from '@/domain';
import { openConcept } from '@/navigation';
import { toast } from '@/shared/ui/toast';

/** More could not be read before the message disappears. */
const SHOWN = 3;

/** Says that a concept is called “Kafka (2)” now, because there is another “Kafka”, or has lost one of its other names to it. That can also happen while something is saved, or before the app has appeared. */
export function NumberedNames() {
  const isWaiting = useNumberedNames(({ names }) => names.length > 0);
  useEffect(() => {
    if (isWaiting) tell(takeNumberedNames());
  }, [isWaiting]);
  return null;
}

const quoted = (name: string) => `“${firstLine(name)}”`;

const list = (names: readonly string[]): string => {
  const more = names.length - SHOWN;
  return names.slice(0, SHOWN).join(', ') + (more > 0 ? ` and ${more} more` : '');
};

function tell(names: readonly NumberedName[]): void {
  const [first, ...others] = names;
  if (!first) return;
  if (others.length === 0) {
    toast({
      title: `${quoted(first.wanted)} exists already`,
      description: first.isOther
        ? `So ${quoted(first.title)} does not have it as another name any more.`
        : `So this one is called ${quoted(first.title)} now.`,
      action: { label: 'Open', onClick: () => openConcept(first.id) },
    });
    return;
  }
  const numbered = names.filter(({ isOther }) => !isOther).map(({ title }) => quoted(title));
  const lost = names
    .filter(({ isOther }) => isOther)
    .map(({ title, wanted }) => `${quoted(title)} is not called ${quoted(wanted)} any more`);
  toast({
    title: `${names.length} names exist already`,
    description: [
      numbered.length > 0 && `So these are called ${list(numbered)} now.`,
      lost.length > 0 && `${list(lost)}.`,
    ]
      .filter(Boolean)
      .join(' '),
  });
}
