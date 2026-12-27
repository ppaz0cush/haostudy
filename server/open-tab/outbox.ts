export interface Outbox<T> {
  put: (message: T) => void;
  close: () => void;
  /** Sends what is there and what still comes, until it is closed. */
  empty: (send: (message: T) => void) => Promise<void>;
}

/**
 * In this runtime, only the request that has accepted a connection can use it, but all of them share memory and promises. So the others put their
 * messages here, and that request waits for them.
 */
export function createOutbox<T>(): Outbox<T> {
  const messages: T[] = [];
  const state = { isOpen: true, wake: () => {} };
  return {
    put(message) {
      messages.push(message);
      state.wake();
    },
    close() {
      state.isOpen = false;
      state.wake();
    },
    async empty(send) {
      while (state.isOpen) {
        messages.splice(0).forEach(send);
        await new Promise<void>((resolve) => (state.wake = resolve));
      }
    },
  };
}
