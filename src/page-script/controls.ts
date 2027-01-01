/** Check boxes, radio buttons, choices and text fields, and how they are found again. */
export type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
export const CONTROLS = 'input,select,textarea';

export type Value = boolean | string | string[];

/** What a control is called. Together, it is as good a name as there can be: a page that was made again often counts its ids anew, and has the same words. */
export interface Name {
  kind: string;
  id: string;
  /** What stands beside it, such as "Learn Java streams". */
  label: string;
  /** The heading above it. */
  section: string;
  /** For several that are called the same. */
  count: number;
}
export interface Found extends Name {
  control: Control;
}

const TEXT_TYPES =
  'text number date time datetime-local month week email url tel range color'.split(' ');

/** Null for what is never remembered: passwords, files, and everything in which nobody fills in something. */
function kindOf(control: Control): string | null {
  if (control instanceof HTMLSelectElement) return 'select';
  if (control instanceof HTMLTextAreaElement) return 'text';
  const { type } = control;
  if (type === 'checkbox' || type === 'radio') return type;
  return TEXT_TYPES.includes(type) ? 'text' : null;
}

const normalize = (text: string): string =>
  text
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase()
    .slice(0, 160);

/** The words in an element, without those in fields and buttons. */
function wordsIn(node: Node): string {
  if (node instanceof Text) return node.data;
  if (node instanceof Element && node.matches(`${CONTROLS},button,script,style`)) return '';
  return Array.from(node.childNodes, wordsIn).join(' ');
}

/** What somebody reads beside it. Many pages have no `label`, and only put words into the same line. */
function labelOf(control: Control): string {
  const named = [
    control.getAttribute('aria-label'),
    ...Array.from(control.labels ?? [], wordsIn),
    control.getAttribute('placeholder'),
    control.title,
  ];
  const label = named.map((text) => normalize(text ?? '')).find(Boolean);
  if (label) return label;
  for (
    let around = control.parentElement;
    around && around !== document.body;
    around = around.parentElement
  ) {
    if (around.querySelectorAll(CONTROLS).length > 1) break;
    const words = normalize(wordsIn(around));
    if (words) return words;
  }
  return '';
}

/** A page is not remembered with what he was looking for in it. */
const isSearch = (label: string): boolean => /^(search|filter|find)\b/.test(label);

/** Of each control, what it was called when it was seen first: its words can change with a click, such as to "done". */
const names = new WeakMap<Control, Omit<Name, 'section' | 'count'> | null>();
function nameOf(control: Control): Omit<Name, 'section' | 'count'> | null {
  const known = names.get(control);
  if (known !== undefined) return known;
  const kind = kindOf(control);
  const label = kind ? labelOf(control) : '';
  // Within a group, all radio buttons have the same name, and often check boxes as well.
  const isOne = kind === 'checkbox' || kind === 'radio';
  const id =
    control.id || (control.name && (isOne ? `${control.name}=${control.value}` : control.name));
  const name = kind && !(kind === 'text' && isSearch(label)) ? { kind, id, label } : null;
  names.set(control, name);
  return name;
}

const keyOf = ({ kind, id, label, section, count }: Name): string =>
  [kind, id, label, section, count].join('\n');
export function nameIn(key: string): Name {
  const [kind = '', id = '', label = '', section = '', count = '0'] = key.split('\n');
  return { kind, id, label, section, count: Number(count) };
}

/** Everything that is on the page at this moment, by its key. */
export function findControls(): Map<string, Found> {
  const found = new Map<string, Found>();
  let section = '';
  for (const element of document.querySelectorAll(`h1,h2,h3,h4,h5,h6,summary,legend,${CONTROLS}`)) {
    if (!element.matches(CONTROLS)) {
      section = normalize(wordsIn(element)).slice(0, 80);
      continue;
    }
    const control = element as Control;
    const name = nameOf(control);
    if (!name) continue;
    const one = { ...name, section, count: 0, control };
    while (found.has(keyOf(one))) one.count++;
    found.set(keyOf(one), one);
  }
  return found;
}

export function valueOf(control: Control): Value {
  if (control instanceof HTMLSelectElement && control.multiple) {
    return Array.from(control.selectedOptions, ({ value }) => value);
  }
  return isSwitch(control) ? control.checked : control.value;
}
const isSwitch = (control: Control): control is HTMLInputElement =>
  control instanceof HTMLInputElement && ['checkbox', 'radio'].includes(control.type);

/** Whether it is as the HTML says, so that no script of the page has filled it in. */
export function isUntouched(control: Control): boolean {
  if (control instanceof HTMLSelectElement) {
    const { options } = control;
    const hasDefault = Array.from(options).some(({ defaultSelected }) => defaultSelected);
    return Array.from(options).every(
      ({ selected, defaultSelected }, index) =>
        selected === (hasDefault ? defaultSelected : !control.multiple && index === 0),
    );
  }
  return isSwitch(control)
    ? control.checked === control.defaultChecked
    : control.value === control.defaultValue;
}

export const isSame = (a: Value, b: Value): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Fills it in as if he had done it, so that the page counts it, moves its progress bar, and goes on from there. */
export function fillIn(control: Control, value: Value): void {
  if (isSwitch(control)) {
    // Another button of the group is chosen in its place.
    if (control.type === 'radio' && value !== true) return;
    // React and others listen to the click.
    if (control.checked !== value) quietly(() => control.click());
    if (control.isConnected && control.checked !== value) setIn(control, 'checked', value);
    return;
  }
  if (control instanceof HTMLSelectElement && Array.isArray(value)) {
    for (const option of control.options) option.selected = value.includes(option.value);
  } else setIn(control, 'value', value);
  for (const type of ['input', 'change']) {
    quietly(() => control.dispatchEvent(new Event(type, { bubbles: true })));
  }
}

/** React notices when somebody sets the property of the element itself, and then takes the event for its own. */
function setIn(control: Control, property: 'checked' | 'value', value: Value): void {
  const prototype = Object.getPrototypeOf(control) as object;
  Object.getOwnPropertyDescriptor(prototype, property)?.set?.call(control, value);
}

/** Without "Congratulations!" each time that the page is opened. */
function quietly(act: () => void): void {
  const { alert } = window;
  window.alert = () => {};
  try {
    act();
  } finally {
    window.alert = alert;
  }
}
