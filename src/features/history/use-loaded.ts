import { useEffect, useEffectEvent, useRef, useState } from 'react';

export const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Reads something from the server, and again whenever `trigger` changes. Meanwhile, and when that fails, it keeps what
 * it had.
 */
export function useLoaded<T, K>(trigger: K, load: (trigger: K) => Promise<T>) {
  const [state, setState] = useState<{ value?: T; problem?: string }>({});
  const turn = useRef(0);

  const read = (cause: K) => {
    const own = ++turn.current;
    load(cause).then(
      (value) => own === turn.current && setState({ value }),
      (error: unknown) =>
        own === turn.current && setState((earlier) => ({ ...earlier, problem: reasonOf(error) })),
    );
  };
  const start = useEffectEvent(read);

  useEffect(() => {
    start(trigger);
    return () => {
      turn.current += 1;
    };
  }, [trigger]);

  return { ...state, reload: () => read(trigger) };
}
