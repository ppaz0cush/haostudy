/**
 * The clock of a computer can be set back at any time. Where WSL and Windows disagree about it, that
 * happens every few seconds, and tests that compare times would fail now and then. Tests get a clock
 * that only goes forward; what the app does when it is set back has tests of its own.
 */
const start = Date.now() - performance.now();
const now = () => Math.floor(start + performance.now());

globalThis.Date = new Proxy(Date, {
  construct: (target, values, newTarget) =>
    Reflect.construct(target, values.length > 0 ? values : [now()], newTarget) as Date,
  get: (target, key) => (key === 'now' ? now : (Reflect.get(target, key) as unknown)),
});
