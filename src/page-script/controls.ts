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
  /** The words of its card or line, when several have the same label, such as "solved". In front stands how far that reaches: "3:two sum easy". */
  context: string;
  /** For several that are called the same nevertheless. */
  count: number;
}
/** Whether other fields of the page are called the same, or are apart from the number in front: "1. review" and "2. review". */
export type Others = 'same' | 'numbered' | undefined;
export interface Found extends Name {
  control: Control;
  others: Others;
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
  // And not "Find out …" or "Tìm hiểu …", which ask for what he has learned.
  /^[^\p{L}]*(search|filter|find(?! out)|tìm(?! hiểu)|lọc)(?!\p{L})/iu.test(
    input.placeholder || input.ariaLabel || '',
  );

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
const UNITS =
  'day|week|month|step|phase|part|stage|level|chapter|module|lesson|unit|section|question|ngày|tuần|tháng|bước|phần|chương|bài|giai đoạn|câu';
/** In a longer version of a page, "2. Kafka" is "3. Kafka", and "Day 2: Kafka" is "Day 3: Kafka". */
const NUMBERED = new RegExp(
  `^[^\\p{L}\\p{N}]*(\\d+(?:\\.\\d+)*\\s*(?:[.)](?!\\d)|[:–—-](?=\\s))|(?:${UNITS})\\s+\\d+(?![\\p{L}\\p{N}]))(?=.*\\p{L})`,
  'iu',
);
/** How many are done: "3 tasks left", "done: 3". */
const COUNTED = new RegExp(
  ['(?<=(?<!\\p{L})(?:done|completed?|finished|solved|learned|left|remaining|total|progress|score|points|xp|streak|xong|hoàn thành|đã học|còn|còn lại|điểm|tiến độ) )\\d+(?= |$)',
   '(?<= |^)\\d+(?= (?:\\p{L}+ ){0,2}(?:done|completed|finished|solved|learned|left|remaining|to go|xp|points|xong|hoàn thành|còn lại|điểm)(?!\\p{L}))'].join('|'), // prettier-ignore
  'gu',
);
/** What is left of the words in a page: "learn java streams". A number in front is set apart: "2. learn java streams". `isAround`: these are the words of a whole card, in which something can be counted. */
export function asLabel(text: string, isAround = false): string {
  const [whole = '', number = ''] = NUMBERED.exec(text.replace(/\s+/g, ' ')) ?? [];
  const clean = (words: string): string =>
    normalize(
      normalize(words)
        .replace(isAround ? COUNTED : '', ' ')
        .replace(STATE, ' '),
    );
  const words = clean(text.replace(/\s+/g, ' ').slice(whole.length));
  return number && words ? `${normalize(number)}. ${words}` : clean(text);
}
export const withoutNumber = (label: string): string => label.replace(/^[^.]*\d\. /, '');

/** The words in an element, without those in fields and buttons. In an element in which he can write, they can be others each time. */
function wordsIn(node: Node, hasEditable = true): string {
  if (node instanceof Text) return node.data;
  if (node instanceof Element && node.matches(`${FIELDS},button,script,style${hasEditable ? '' : ',[contenteditable]'}`)) return ''; // prettier-ignore
  return Array.from(node.childNodes, (child) => wordsIn(child, hasEditable)).join(' ');
}

/** A page can have thousands of fields, and each of them asks for the same elements around it. */
interface Around {
  words: string;
  fields: readonly Element[];
}
const around = { fields: new WeakMap<Element, Around>(), editable: new WeakMap<Element, Around>() };
function lookAround(element: Element, control: Control): Around {
  const isField = 'value' in control;
  const known = isField ? around.fields : around.editable;
  let found = known.get(element);
  if (!found) {
    const fields = Array.from(element.querySelectorAll(isField ? FIELDS : '[contenteditable]'));
    // Of a whole list, nobody asks for the words.
    found = { fields, words: fields.length > MOST_IN_LINE ? '' : wordsIn(element, isField) };
    known.set(element, found);
  }
  return found;
}
const MOST_IN_LINE = 12;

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

/** In a table, the beginning of the line and the head of the column. */
function wordsInTable(control: Control): string {
  const cell = control.closest<HTMLTableCellElement>('td,th');
  const row = cell?.closest('tr');
  const table = row?.closest('table');
  if (!row || !table) return '';
  const head = table.rows[0]!;
  const top = head === row ? undefined : head.cells[cell!.cellIndex];
  const words = lookAround(row, control).words;
  // With nothing but fields in it, a line is only the third of ten.
  const line = asLabel(words) ? words : `#${row.rowIndex}/${table.rows.length}`;
  return top || asLabel(words) ? `${line} ${top ? wordsIn(top) : ''}` : '';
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
    let element = control.parentElement;
    element && element !== document.body;
    element = element.parentElement
  ) {
    const { fields, words } = lookAround(element, control);
    if (fields.length > MOST_IN_LINE || (!('value' in control) && fields.length > 1)) break;
    const label = asLabel(words);
    if (!label) continue;
    if (fields.length < 2) return label.slice(0, LONGEST);
    // Several in one line, such as "Kafka ☐ ☐". A whole list says nothing about one of them, and with one more in it, it is another list.
    return label.length < LONGEST ? `${label} #${fields.indexOf(control)}/${fields.length}` : '';
  }
  // Such as the name of a step that he can change.
  return 'value' in control ? '' : asLabel(wordsIn(control)).slice(0, LONGEST);
}

const asHeading = (words: string): string =>
  normalize(normalize(words).replace(COUNTED, ' ')).slice(0, 80);
const COUNTER = new RegExp(`(?<!(?:${UNITS}) )(?<= |^)\\d+(?= |$)`, 'gu');
const withoutCounter = (words: string): string => words.replace(COUNTER, '#');
/** What the headings were when somebody has looked last, and for those that have only counted since, what they were first. */
let headings: readonly string[] = [];
const firstHeadings = new Map<string, string>();
/** Only ticks so far: a heading in which a number has changed by that is still the same one. With a button, it can be another week. */
let isOnlyTicked = false;
/** What the headings are called, in their order. */
function nameHeadings(elements: readonly Element[]): readonly string[] {
  const now = elements.map((element) => asHeading(wordsIn(element)));
  if (isOnlyTicked && now.length === headings.length) {
    for (const [index, heading] of now.entries()) {
      const before = headings[index]!;
      if (heading === before || withoutCounter(heading) !== withoutCounter(before)) continue;
      firstHeadings.set(heading, firstHeadings.get(before) ?? before);
    }
  }
  headings = now;
  return now.map((heading) => firstHeadings.get(heading) ?? heading);
}

/** Of an ordinary element, what was in it when it was seen first. */
const firstWords = new WeakMap<Control, string>();
type OwnName = Omit<Name, 'section' | 'context' | 'count'>;
/** Of each control, what it was called when it was seen first. Null for what is never remembered: a password stays one when a page shows it. */
const names = new WeakMap<Control, OwnName | null>();

/** Those whose words were read since the page has changed the last time. */
let upToDate = new WeakSet<Control>();
/** Call it when the page has changed something in itself. */
export function noteChange(): void {
  upToDate = new WeakSet();
  [around.fields, around.editable] = [new WeakMap(), new WeakMap()];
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
  isOnlyTicked = control instanceof HTMLInputElement && control.type === 'checkbox';
  return control;
}
export const isUsed = (control: Control | undefined): boolean =>
  control !== undefined && control === used?.control;
/**
 * Many pages draw everything anew with each click. When nothing there has the words of the one that he has used, what stands in its place is the same, whatever its words are now. But what is done
 * can also move to the end of the list.
 */
function followUsed(): void {
  if (!used || used.control.isConnected || Date.now() - used.at > AT_ONCE) return;
  const name = names.get(used.control);
  const all = allControls();
  const fresh = all.filter((control) => !names.has(control) && kindOf(control) === name?.kind);
  const byId = name?.id ? fresh.find(({ id }) => id === name.id) : undefined;
  const same = byId ?? fresh.find((control) => labelOf(control) === name?.label);
  const inPlace = all.length === used.count ? all[used.index] : undefined;
  const control = same ?? (inPlace && fresh.includes(inPlace) ? inPlace : undefined);
  if (!name || !control) return;
  if (!same || byId) names.set(control, name);
  const context = contexts.get(used.control);
  if (context) contexts.set(control, context);
  used.control = control;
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
  if (known?.id === id && (control === used?.control || isMore(known.label, label))) {
    return known;
  }
  const name = kind === null ? null : { kind, id, label };
  if (kind === 'words') firstWords.set(control, control.innerHTML);
  names.set(control, name);
  return name;
}

/** Whether one of both only says something more. With another word or number in it, it can be another step: "chapter 1" and "chapter 2". */
export function isMore(before: string, now: string): boolean {
  if (before === now) return true;
  const [a, b] = [before, now].map((text) => new Set(text.split(' ').filter(Boolean)));
  const [less, more] = a!.size < b!.size ? [a!, b!] : [b!, a!];
  return less.size > 0 && [...less].every((word) => more.has(word));
}

const keyOf = ({ kind, id, label, section, context, count }: Name): string =>
  [kind, id, label, section, context, count].join('\n');
export function nameIn(key: string): Name {
  const [kind = '', id = '', label = '', section = '', context = '', count = '0'] = key.split('\n');
  return { kind, id, label, section, context, count: Number(count) };
}

/** Without how far it reaches, which is something else in another version of the page. */
export const wordsOfContext = (context: string): string => context.replace(/^\d+:/, '');

/** Labels that several have, and how many elements above the field its card is. It stays so when a filter of the page shows only one of them. */
const repeated = new Map<string, number>();
export function noteRepeated({ kind, label, context }: Name): void {
  if (context) repeated.set(`${kind}\n${label}`, Number.parseInt(context, 10));
}
/** How far one can go up until there is another one with the same label: that is the card or the line. */
function depthOf(control: Control, others: readonly (Control | undefined)[]): number {
  let depth = 0;
  for (let element = control.parentElement; element; element = element.parentElement) {
    if (others.some((other) => other && element.contains(other))) break;
    depth++;
  }
  return depth;
}
/** As with its own words, those around it can say something more after the click, such as when that was, or how many are done by now. */
const contexts = new WeakMap<Control, string>();
/** Those that were there when somebody has looked last, by what they are without numbers. A page can have drawn everything anew since. */
let lastContexts = new Map<string, Set<string>>();
function contextOf(control: Control, label: string, depth: number): string {
  let element: Element | null = control;
  for (let level = 0; level < depth && element; level++) element = element.parentElement;
  const words = element && element !== document.body ? asLabel(wordsIn(element, false), true) : '';
  const own = words.replace(label, '').trim().slice(0, 80);
  const now = own && `${depth}:${own}`;
  const known = contexts.get(control) ?? '';
  const isKnown =
    known !== '' &&
    (control === used?.control ||
      isMore(wordsOfContext(known), own) ||
      (isOnlyTicked && withoutCounter(known) === withoutCounter(now)));
  const similar = lastContexts.get(shapeOf(label, now));
  const [only] = similar?.size === 1 ? similar : [];
  const context = isKnown ? known : ((isOnlyTicked ? only : undefined) ?? now);
  contexts.set(control, context);
  return context;
}
const shapeOf = (label: string, context: string): string => `${label}\n${withoutCounter(context)}`;

/** Everything that is on the page at this moment, by its key. */
export function findControls(): Map<string, Found> {
  followUsed();
  const all: (OwnName & { control: Control; section: string })[] = [];
  const elements = Array.from(document.querySelectorAll(`${HEADINGS},${CONTROLS}`));
  const sections = nameHeadings(elements.filter((element) => !element.matches(CONTROLS))).values();
  let section = '';
  for (const element of elements) {
    if (!element.matches(CONTROLS)) {
      const heading = sections.next().value ?? '';
      // A large number at the top, such as how many are done, is no heading.
      if (!/^[\d ]*$/.test(heading)) section = heading;
      continue;
    }
    const control = element as Control;
    const name = nameOf(control);
    if (name) all.push({ ...name, section, control });
  }
  for (const [way, same] of Map.groupBy(all, ({ kind, label }) => `${kind}\n${label}`)) {
    if (same.length < 2 || !same[0]!.label || repeated.has(way)) continue;
    const depths = same.map(({ control }, index) =>
      depthOf(control, [same[index - 1]?.control, same[index + 1]?.control]),
    );
    repeated.set(way, Math.min(...depths));
  }
  const whole = all.map((one) => {
    const depth = repeated.get(`${one.kind}\n${one.label}`);
    return { ...one, context: depth ? contextOf(one.control, one.label, depth) : '' };
  });
  lastContexts = new Map();
  for (const { label, context } of whole) {
    const shape = shapeOf(label, context);
    lastContexts.set(shape, (lastContexts.get(shape) ?? new Set()).add(context));
  }
  const found = new Map<string, Found>();
  const [nameless, same, numbered] = [new Count(), new Count(), new Count()];
  for (const one of whole) {
    same.add(sameOf(one));
    numbered.add(numberedOf(one));
  }
  for (const one of whole) {
    const count = nameless.add(keyOf({ ...one, count: 0 })) - 1;
    const others = same.of(sameOf(one)) > 1 ? 'same' : numbered.of(numberedOf(one)) > 1 ? 'numbered' : undefined; // prettier-ignore
    found.set(keyOf({ ...one, count }), { ...one, count, others });
  }
  return found;
}
const HEADINGS = 'h1,h2,h3,h4,h5,h6,summary,legend';
const sameOf = ({ kind, label, context }: Omit<Name, 'count'>): string =>
  [kind, label, wordsOfContext(context)].join('\n');
const numberedOf = ({ kind, label, context }: Omit<Name, 'count'>): string =>
  [kind, withoutNumber(label), withoutNumber(wordsOfContext(context))].join('\n');
class Count {
  readonly #counts = new Map<string, number>();
  add(name: string): number {
    const count = this.of(name) + 1;
    this.#counts.set(name, count);
    return count;
  }
  of = (name: string): number => this.#counts.get(name) ?? 0;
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

/** What the page could call this, besides its words. */
export function choicesOf(control: Control): string[] {
  if (control instanceof HTMLSelectElement) return Array.from(control.selectedOptions, ({ value }) => value); // prettier-ignore
  if (isSwitch(control)) return control.type === 'radio' ? [control.value] : [];
  return 'value' in control ? [] : [control.textContent ?? ''];
}

/** What a script of the page has written into a field for a day or a time: usually today. Null when that is the HTML, or nothing. */
export const dateByPage = (control: Control): string | null =>
  control instanceof HTMLInputElement &&
  ['date', 'month', 'week', 'time', 'datetime-local'].includes(control.type) &&
  control.value !== '' &&
  control.value !== control.defaultValue
    ? control.value
    : null;
/** Whether it is for sentences of his own, and not for a number, a day or one word. */
export const isForNotes = (control: Control): boolean =>
  control instanceof HTMLTextAreaElement || !('value' in control);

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

/**
 * Fills it in as if he had done it, so that the page counts it, moves its progress bar, and goes on from there. Returns whether that was possible: a choice can be missing, or come later. With
 * `isSilent`, the page hears nothing of it: it would count its points twice, or load itself again.
 */
export function fillIn(control: Control, value: Value, isSilent = false): boolean {
  if (isSwitch(control)) {
    // Another button of the group is chosen in its place.
    if (control.type === 'radio' && value !== true) return true;
    isOnlyTicked = true;
    // React and others listen to the click.
    if (control.checked !== value && !isSilent) quietly(() => control.click());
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
  for (const type of isSilent ? [] : ['input', 'change']) {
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
