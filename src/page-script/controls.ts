/** Check boxes, radio buttons, choices and text fields, and how they are found again. Some pages make a field for notes of an ordinary element. */
export type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLElement;
const FIELDS = 'input,select,textarea';
export const CONTROLS = `${FIELDS},[contenteditable]`;

/** Of a choice, its words: what a page calls it otherwise is often only its number. */
export type Value = boolean | string | string[];

/** What a control is called. */
export interface Name {
  kind: string;
  id: string;
  /** What stands beside it, such as "learn java streams". */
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
  if (control instanceof HTMLTextAreaElement) return control.readOnly ? null : 'text';
  if (!(control instanceof HTMLInputElement)) return isEditable(control) ? 'words' : null;
  const { type, readOnly } = control;
  if (type === 'checkbox' || type === 'radio') return type;
  // A page shows a sum in one that nobody can change.
  return TEXT_TYPES.includes(type) && !readOnly && !isSearch(control) ? 'text' : null;
}
const isSwitch = (control: Control): control is HTMLInputElement =>
  control instanceof HTMLInputElement && ['checkbox', 'radio'].includes(control.type);

/** Not a whole page that can be written in, and not an element around other fields. */
const isEditable = (element: HTMLElement): boolean =>
  element.getAttribute('contenteditable') !== 'false' &&
  element !== document.body &&
  element.querySelector(CONTROLS) === null;

/** A page is not remembered with what he was looking for in it. */
const isSearch = (input: HTMLInputElement): boolean =>
  /^\W*(search|filter|find|tìm|lọc)/i.test(input.placeholder || input.ariaLabel || '');

/** What changes with each click: "3/10", "40%" and "(3)". */
const COUNTS = /\d+\s*(?:\/|of|trên)\s*\d+|\d+(?:[.,]\d+)?\s*%|[([]\s*\d+\s*[)\]]/gi;
const normalize = (text: string): string =>
  text
    .replace(COUNTS, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();
/** What says whether it is done, and so is another word after the click. */
const STATE =
  /(?<!\p{L})(?:to ?do|not (?:started|done|yet)|done|completed?|finished|pending|in progress|incomplete|chưa (?:xong|hoàn thành|làm|học)|đã (?:xong|hoàn thành|làm|học)|hoàn thành|xong)(?!\p{L})/giu;
const LONGEST = 160;
const asLabel = (text: string): string => normalize(normalize(text).replace(STATE, ' '));

/** The words in an element, without those in fields and buttons, and without what is in `control` itself. */
function wordsIn(node: Node, control?: Control): string {
  if (node instanceof Text) return node.data;
  if (node === control) return '';
  if (node instanceof Element && node.matches(`${FIELDS},button,script,style`)) return '';
  return Array.from(node.childNodes, (child) => wordsIn(child, control)).join(' ');
}

/** What follows a check box in the same line: `<input type="checkbox"> Partitions<br>`. */
function wordsAfter(control: Control): string {
  let words = '';
  for (let next = control.nextSibling; next; next = next.nextSibling) {
    const isEnd =
      next instanceof Element &&
      (next.matches(`${FIELDS},br,hr,p,div,ul,ol,li,table,h1,h2,h3,h4,h5,h6`) ||
        next.querySelector(FIELDS) !== null);
    if (isEnd) break;
    words += wordsIn(next);
  }
  return words;
}

/** A table can have thousands of fields, and each of them asks for the same words. */
let wordsOfRows = new WeakMap<Element, string>();
function wordsOfRow(row: Element): string {
  const known = wordsOfRows.get(row) ?? wordsIn(row);
  wordsOfRows.set(row, known);
  return known;
}
/** In a table, the beginning of the line and the head of the column. */
function wordsInTable(control: Control): string {
  const cell = control.closest<HTMLTableCellElement>('td,th');
  const row = cell?.closest('tr');
  if (!row) return '';
  const head = row.closest('table')?.rows[0];
  const top = head && head !== row ? head.cells[cell!.cellIndex] : undefined;
  return `${'value' in control ? wordsOfRow(row) : wordsIn(row, control)} ${top ? wordsOfRow(top) : ''}`;
}

/** What somebody reads beside it. Many pages have no `label`, and only put words into the same line. Empty when nothing says which one it is. */
function labelOf(control: Control): string {
  const labels = 'labels' in control ? (control.labels ?? []) : [];
  const ways: (() => string | null | undefined)[] = [
    () => control.ariaLabel,
    () => Array.from(labels, (label) => wordsIn(label)).join(' '),
    () => (isSwitch(control) ? wordsAfter(control) : control.getAttribute('placeholder')),
    () => control.dataset.placeholder,
    () => control.title,
    () => wordsInTable(control),
  ];
  for (const way of ways) {
    const label = asLabel(way() ?? '');
    if (label) return label.slice(0, LONGEST);
  }
  for (
    let around = control.parentElement;
    around && around !== document.body;
    around = around.parentElement
  ) {
    const isField = 'value' in control;
    const fields = Array.from(around.querySelectorAll(isField ? FIELDS : '[contenteditable]'));
    if (!isField && fields.length > 1) break;
    const label = asLabel(wordsIn(around, control));
    if (!label) continue;
    if (fields.length < 2) return label.slice(0, LONGEST);
    // Several in one line, such as "Kafka ☐ ☐". A whole list says nothing about one of them, and with one more in it, it is another list.
    return label.length < LONGEST ? `${label} #${fields.indexOf(control)}/${fields.length}` : '';
  }
  // Such as the name of a step that he can change.
  return 'value' in control ? '' : asLabel(wordsIn(control)).slice(0, LONGEST);
}

/** Of an ordinary element, what was in it when it was seen first. */
const firstWords = new WeakMap<Control, string>();
type OwnName = Omit<Name, 'section' | 'count'>;
/** Of each control, what it was called when it was seen first. Null for what is never remembered: a password stays one when a page shows it. */
const names = new WeakMap<Control, OwnName | null>();

/** Those whose words were read since the page has changed the last time. */
let upToDate = new WeakSet<Control>();
/** Call it when the page has changed something in itself. */
export function noteChange(): void {
  upToDate = new WeakSet();
  wordsOfRows = new WeakMap();
}

/** What he has just used. */
let used: { control: Control; index: number; count: number; at: number } | null = null;
/** How long a page may take to draw everything anew because of that. */
const AT_ONCE = 1_000;
const allControls = () => Array.from(document.querySelectorAll<Control>(CONTROLS));
/** Returns the field, if it was one. */
export function noteUse(target: EventTarget | null): Control | null {
  const element = target instanceof Element ? target : null;
  const control = element?.closest<Control>(CONTROLS) ?? element?.closest('label')?.control ?? null;
  const all = control ? allControls() : [];
  used = control && { control, index: all.indexOf(control), count: all.length, at: Date.now() };
  return control;
}
export const isUsed = (control: Control | undefined): boolean =>
  control !== undefined && control === used?.control;
/** Many pages draw everything anew with each click. What stands in the place of the one that he has used is the same, whatever its words are now. */
function followUsed(): void {
  if (!used || used.control.isConnected || Date.now() - used.at > AT_ONCE) return;
  const name = names.get(used.control);
  const all = allControls();
  const same = (name?.id && document.getElementById(name.id)) || (all.length === used.count && all[used.index]) || null; // prettier-ignore
  if (!name || !same || names.has(same) || kindOf(same) !== name.kind) return;
  names.set(same, name);
  used.control = same;
}

/**
 * Its words can change when he ticks it, such as to "great!", and then it is still the same. But a page can also use its fields again for something else, such as the steps of another week:
 * then they are others by now.
 */
function nameOf(control: Control): OwnName | null {
  const known = names.get(control);
  if (known === null || (known && upToDate.has(control))) return known;
  upToDate.add(control);
  const kind = kindOf(control);
  const label = kind ? labelOf(control) : '';
  // Within a group, all radio buttons have the same name, and often check boxes as well.
  const { name: given = '', value = '' } = control as Partial<HTMLInputElement>;
  const id = control.id || (given && (isSwitch(control) ? `${given}=${value}` : given));
  if (known?.id === id && (control === used?.control || isSimilar(known.label, label))) {
    return known;
  }
  const name = kind === null ? null : { kind, id, label };
  if (kind === 'words') firstWords.set(control, control.innerHTML);
  names.set(control, name);
  return name;
}

/** Whether at least half of the words are the same. */
export function isSimilar(before: string, now: string): boolean {
  if (before === now) return true;
  const [a, b] = [before, now].map((text) => new Set(text.split(' ')));
  const common = [...a!].filter((word) => b!.has(word)).length;
  return common * 2 >= Math.max(a!.size, b!.size);
}

const keyOf = ({ kind, id, label, section, count }: Name): string =>
  [kind, id, label, section, count].join('\n');
export function nameIn(key: string): Name {
  const [kind = '', id = '', label = '', section = '', count = '0'] = key.split('\n');
  return { kind, id, label, section, count: Number(count) };
}

/** Everything that is on the page at this moment, by its key. */
export function findControls(): Map<string, Found> {
  followUsed();
  const found = new Map<string, Found>();
  /** How many there were with this name so far. */
  const counts = new Map<string, number>();
  let section = '';
  for (const element of document.querySelectorAll(`h1,h2,h3,h4,h5,h6,summary,legend,${CONTROLS}`)) {
    if (!element.matches(CONTROLS)) {
      section = normalize(wordsIn(element)).slice(0, 80);
      continue;
    }
    const control = element as Control;
    const name = nameOf(control);
    if (!name) continue;
    const first = keyOf({ ...name, section, count: 0 });
    const count = counts.get(first) ?? 0;
    counts.set(first, count + 1);
    const one = { ...name, section, count, control };
    found.set(keyOf(one), one);
  }
  return found;
}

const textOf = ({ text, value }: HTMLOptionElement): string => text.trim() || value;
export function valueOf(control: Control): Value {
  if (control instanceof HTMLSelectElement) {
    const chosen = Array.from(control.selectedOptions, textOf);
    return control.multiple ? chosen : (chosen[0] ?? '');
  }
  if (isSwitch(control)) return control.checked;
  return 'value' in control ? control.value : control.innerHTML;
}

/** Whether a script of the page has ticked it, and not the HTML. */
export const isTickedByScript = (control: Control): boolean =>
  isSwitch(control) && control.checked && !control.defaultChecked;
export const isTicked = (control: Control): boolean => isSwitch(control) && control.checked;
/** Whether it is as if nobody had ever used it. */
export function isEmpty(control: Control): boolean {
  if (isSwitch(control)) return !control.checked;
  if (control instanceof HTMLSelectElement) return control.selectedIndex < 1;
  return 'value' in control
    ? control.value === '' || control.value === control.defaultValue
    : control.innerHTML === firstWords.get(control) || control.textContent === '';
}

export const isSame = (a: Value, b: Value): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Fills it in as if he had done it, so that the page counts it, moves its progress bar, and goes on from there. Returns whether that was possible: a choice can be missing, or come later. */
export function fillIn(control: Control, value: Value): boolean {
  if (isSwitch(control)) {
    // Another button of the group is chosen in its place.
    if (control.type === 'radio' && value !== true) return true;
    // React and others listen to the click.
    if (control.checked !== value) quietly(() => control.click());
    if (control.isConnected && control.checked !== value) setIn(control, 'checked', value);
    return true;
  }
  if (control instanceof HTMLSelectElement) {
    const wanted = [value].flat();
    const options = Array.from(control.options);
    if (!wanted.every((text) => options.some((option) => textOf(option) === text))) return false;
    if (control.multiple) {
      for (const option of options) option.selected = wanted.includes(textOf(option));
    } else setIn(control, 'value', options.find((option) => textOf(option) === value)?.value ?? '');
  } else if ('value' in control) setIn(control, 'value', value);
  else control.innerHTML = String(value);
  for (const type of ['input', 'change']) {
    quietly(() => control.dispatchEvent(new Event(type, { bubbles: true })));
  }
  return true;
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
