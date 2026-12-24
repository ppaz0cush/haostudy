/**
 * Remembers the result for the most recent arguments, compared by reference. Store collections
 * are immutable, so an index derived from one is reused until that collection changes.
 */
export function memoizeLatest<A extends readonly unknown[], R>(compute: (...args: A) => R) {
  let lastArgs: A | undefined;
  let lastResult: R;
  return (...args: A): R => {
    if (!lastArgs || args.some((arg, index) => arg !== lastArgs![index])) {
      lastResult = compute(...args);
      lastArgs = args;
    }
    return lastResult;
  };
}
