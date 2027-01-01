import { useEffect } from 'react';
import { takeNumberedNames, useNumberedNames } from '@/data';
import { firstLine, type NumberedName } from '@/domain';
import { openConcept } from '@/navigation';
import { toast } from '@/shared/ui/toast';

/** More could not be read before the message disappears. */
const SHOWN = 3;

/** Says that a concept is called "Kafka (2)" now, because there is another "Kafka". That can also happen while something is saved, or before the app has appeared. */
export function NumberedNames() {
  const isWaiting = useNumberedNames(({ names }) => names.length > 0);
  useEffect(() => {
    if (isWaiting) tell(takeNumberedNames());
  }, [isWaiting]);
  return null;
}

const quoted = (name: string) => `“${firstLine(name)}”`;

function tell([first, ...others]: readonly NumberedName[]): void {
  if (!first) return;
  if (others.length === 0) {
    toast({
      title: `${quoted(first.wanted)} exists already`,
      description: `So this one is called ${quoted(first.title)} now.`,
      action: { label: 'Open', onClick: () => openConcept(first.id) },
    });
    return;
  }
  const names = [first, ...others].map(({ title }) => quoted(title));
  const more = names.length - SHOWN;
  toast({
    title: `${names.length} names exist already`,
    description: `So these are called ${names.slice(0, SHOWN).join(', ')}${more > 0 ? ` and ${more} more` : ''} now.`,
  });
}
