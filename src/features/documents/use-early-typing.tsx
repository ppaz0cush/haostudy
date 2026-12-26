import { useRef, useState, type ReactNode } from 'react';

/**
 * Takes the keyboard while the editor is still loading, which can take a second after the start. Without it, the first
 * words would go nowhere, or be shortcuts. `take` ends that, and returns what was typed.
 */
export function useEarlyTyping(isWanted: boolean): { field: ReactNode; take: () => string } {
  const [isWaiting, setWaiting] = useState(isWanted);
  const field = useRef<HTMLTextAreaElement>(null);
  return {
    field: isWaiting && (
      <textarea
        ref={field}
        aria-label="Text, while the editor is loading"
        // The user has just asked for this text, and expects to write in it.
        autoFocus
        className="pointer-events-none fixed top-0 left-0 size-px opacity-0"
      />
    ),
    take: () => {
      const typed = field.current?.value ?? '';
      if (field.current) field.current.value = '';
      setWaiting(false);
      return typed;
    },
  };
}
