import { DOMParser, Fragment, type Schema } from '@tiptap/pm/model';
import { CALLOUT_KINDS, DEFAULT_CALLOUT, type CalloutKind } from '@/domain';

/** The kind of callout that an element stands for, or undefined if it is something else. */
export function calloutOf(element: HTMLElement): CalloutKind | undefined {
  const written = element.dataset.callout;
  // The aside of a website is often something else, such as a list of links.
  if (element.tagName !== 'ASIDE' || written === undefined) return undefined;
  return CALLOUT_KINDS.find((kind) => kind === written) ?? DEFAULT_CALLOUT;
}

/** The first paragraph becomes the text of the callout, and everything else is nested below it. */
export function calloutContent(element: HTMLElement, schema: Schema): Fragment {
  const parser = DOMParser.fromSchema(schema);
  const parts = [...element.childNodes].filter(
    (node) => node instanceof Element || node.textContent?.trim(),
  );
  const [first] = parts;
  const isText = first instanceof HTMLParagraphElement;
  const text = isText
    ? parser.parse(first, { topNode: schema.nodes.paragraph!.create() }).content
    : Fragment.empty;
  const rest = document.createElement('div');
  rest.append(...parts.slice(isText ? 1 : 0).map((node) => node.cloneNode(true)));
  if (!rest.textContent?.trim() && !rest.querySelector('img, table, hr')) return text;
  const nested = parser.parse(rest, { topNode: schema.nodes.blockGroup!.create() });
  return text.addToEnd(nested);
}
