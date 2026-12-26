import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { reasonOf } from '@/shared/lib/format';

/**
 * Reads something from the server, once or again whenever `trigger` changes. Meanwhile, and when that fails, it keeps
 * what it had. Knowledge is in memory and needs none of this.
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
