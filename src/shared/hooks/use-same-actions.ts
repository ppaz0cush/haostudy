import { useLayoutEffect, useRef, useState } from 'react';

type Actions = Readonly<Record<string, (...args: never[]) => void>>;

/** One object for good, whose functions do what those of the latest render do. For a context with hundreds of readers: they are not drawn again only because a function is new. */
export function useSameActions<T extends Actions>(actions: T): T {
  const latest = useRef(actions);
  useLayoutEffect(() => {
    latest.current = actions;
  });
  const [same] = useState(
    () =>
      Object.fromEntries(
        Object.keys(actions).map((name) => [
          name,
          (...args: never[]) => latest.current[name]!(...args),
        ]),
      ) as unknown as T,
  );
  return same;
}
