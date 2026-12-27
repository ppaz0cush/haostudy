const HIDDEN = '[aria-hidden="true"], [data-private], [type="password"], script, style';
const BLOCKS =
  'p, div, li, tr, section, header, nav, aside, main, ul, ol, table, pre, blockquote, form, figure';

const labelOf = (element: Element): string => {
  const label =
    element.getAttribute('aria-label') ??
    (element as HTMLInputElement).labels?.[0]?.textContent ??
    element.getAttribute('title') ??
    element.getAttribute('placeholder') ??
    '';
  return label.trim();
};

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** `display: contents` has no box of its own and therefore never counts as visible. */
const isShown = (element: Element): boolean =>
  element.checkVisibility() || getComputedStyle(element).display === 'contents';

/**
 * Writes down what a part of the page shows. Unlike `innerText` it includes the values of input
 * fields, which hold most titles here, and names icon buttons. Elements marked `data-private`
 * are left out.
 */
export function describeElement(root: Element): string {
  const lines: string[] = [];
  let line = '';
  const endLine = () => {
    const text = clean(line);
    if (text) lines.push(text);
    line = '';
  };

  const visit = (node: Node, inRow: boolean): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      line += node.textContent ?? '';
      return;
    }
    if (!(node instanceof Element) || node.matches(HIDDEN)) return;
    if (!isShown(node)) return;
    if (node.tagName === 'BR') return endLine();
    if (describeControl(node)) return;
    const heading = /^H([1-6])$/.exec(node.tagName);
    const role = node.getAttribute('role');
    const isRow = node.tagName === 'TR' || role === 'row';
    // A table row stays on one line, whatever its cells are made of.
    const isBlock = isRow || (!inRow && (heading !== null || node.matches(BLOCKS)));
    if (isBlock) endLine();
    if (heading) line += `${'#'.repeat(Number(heading[1]))} `;
    if (isRow && node.getAttribute('aria-selected') === 'true') line += '(selected) ';
    node.childNodes.forEach((child) => visit(child, inRow || isRow));
    if (role === 'gridcell' || role === 'columnheader' || node.matches('td, th')) line += ' | ';
    else if (isBlock) endLine();
    // Words and code consist of several elements. Whatever stands beside each other for another reason is no longer "inline".
    else if (getComputedStyle(node).display !== 'inline') line += ' ';
  };

  function describeControl(element: Element): boolean {
    if (element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type)) {
      line += ` ${labelOf(element)}: ${element.checked ? 'on' : 'off'} `;
      return true;
    }
    if (element instanceof HTMLSelectElement) {
      line += ` ${labelOf(element)}: ${element.selectedOptions[0]?.text ?? ''} `;
      return true;
    }
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      if (element.type !== 'hidden' && element.type !== 'file') {
        endLine();
        line = `${labelOf(element)}: ${element.value || '(empty)'}`;
        endLine();
      }
      return true;
    }
    const role = element.getAttribute('role') ?? element.tagName.toLowerCase();
    if (['button', 'tab', 'switch', 'radio', 'checkbox', 'menuitem'].includes(role)) {
      const shown = clean(element.textContent ?? '');
      const label = labelOf(element);
      const name = shown && label && !shown.includes(label) ? `${label}: ${shown}` : shown || label;
      const isOn = ['aria-selected', 'aria-checked', 'aria-pressed'].some(
        (attribute) => element.getAttribute(attribute) === 'true',
      );
      if (name) line += ` [${name}${isOn ? ' ✓' : ''}] `;
      return true;
    }
    return false;
  }

  visit(root, false);
  endLine();
  return lines.join('\n');
}
