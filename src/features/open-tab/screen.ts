import { useOpenDrawing } from '@/features/drawings';
import { describeElement } from './describe-element';

const LONGEST_TEXT = 30_000;

/** What the user sees now, for somebody who cannot look at it. */
export function describeScreen() {
  const { pathname, search, hash } = window.location;
  const parts = [
    ['Page', document.querySelector('main')],
    ['Side panel', document.querySelector('main ~ aside')],
    ...[...document.querySelectorAll('[data-overlay], [role="dialog"]')].map(
      (element) => ['Open on top', element] as const,
    ),
  ] as const;
  const text = parts
    .flatMap(([name, element]) => (element ? [`=== ${name} ===\n${describeElement(element)}`] : []))
    .join('\n\n');
  return {
    screen: {
      path: pathname + search + hash,
      title: document.title,
      theme: document.documentElement.dataset.theme,
      size: { width: window.innerWidth, height: window.innerHeight },
      // While it is hidden, the browser may not have drawn the latest changes.
      visible: document.visibilityState === 'visible',
      selectedNodes: [...document.querySelectorAll('.react-flow__node.selected')].map((node) =>
        node.getAttribute('data-id'),
      ),
      openDrawing: useOpenDrawing.getState().id,
      note: 'Long tables only contain the rows that are scrolled into view.',
    },
    text:
      text.length > LONGEST_TEXT
        ? `${text.slice(0, LONGEST_TEXT).toWellFormed()}\n… shortened`
        : text,
  };
}
