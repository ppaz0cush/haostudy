import type { Id, RelationshipType } from '@/domain';
import type { KnownTitle } from '../../concepts/titles';
import { ApiError } from '../../http/errors';
import { titleKey } from '../../shared/same-title';

interface GivenConcept {
  key: string;
  id?: string | undefined;
  title?: string | undefined;
}

interface GivenConnection {
  source: string;
  target: string;
  kind?: string | undefined;
}

/** One that exists, or the number of a new one in the list. */
type End = Id | number;

/** What the names in a graph mean. */
interface Names {
  /** For each concept in the list the one that exists already; undefined when it is new. */
  existing: readonly (KnownTitle | undefined)[];
  connections: readonly { source: End; target: End; kindId: Id | undefined }[];
}

const quoted = (texts: readonly string[]) => [...new Set(texts)].map((it) => `"${it}"`).join(', ');

/** Says everything that is wrong at once, because an AI has to write the whole graph again. */
export function resolveNames(
  concepts: readonly GivenConcept[],
  connections: readonly GivenConnection[],
  titles: readonly KnownTitle[],
  kinds: readonly RelationshipType[],
): Names {
  const problems: string[] = [];
  const known = findTitles(wantedTitles(concepts, connections, titles), problems);

  const existing = concepts.map(({ id, title }, index) => {
    const place = `concepts.${index}`;
    if (id !== undefined) return known.withId(id) ?? void problems.push(noConcept(place, id));
    if (title !== undefined) return known.withTitle(title, place);
    return void problems.push(`${place}: needs a title, or the id of a concept that exists`);
  });
  /** A key means more than a title: it was chosen for this. */
  const numbers = new Map<string, number>();
  const seen = new Set<string>();
  concepts.forEach(({ key, title }, index) => {
    if (numbers.has(key)) problems.push(`concepts.${index}.key: "${key}" is there twice`);
    numbers.set(key, index);
    const name = existing[index]?.id ?? titleKey(title ?? '');
    if (name && seen.has(name)) problems.push(`concepts.${index}: "${title}" is there twice`);
    seen.add(name);
  });
  const ownTitles = new Map(concepts.map(({ title }, index) => [titleKey(title ?? ''), index]));
  const endOf = (name: string, place: string): End => {
    const number = numbers.get(name) ?? ownTitles.get(titleKey(name));
    if (number !== undefined) return existing[number]?.id ?? number;
    const found = known.withId(name) ?? known.withTitle(name, place);
    if (!found) problems.push(noConcept(place, name));
    return found?.id ?? name;
  };

  const kindOf = findKinds(kinds);
  const unknown = connections.flatMap(({ kind }) => (kind && !kindOf(kind) ? [kind] : []));
  if (unknown.length > 0) {
    problems.push(
      `connections: there is no kind ${quoted(unknown)}, only ${quoted(kinds.map(({ name }) => name))}. Choose one of them, or leave it out and send the words as \`label\``,
    );
  }
  const resolved = connections.map(({ source, target, kind }, index) => {
    const ends = [
      endOf(source, `connections.${index}.source`),
      endOf(target, `connections.${index}.target`),
    ] as const;
    const found = kind ? kindOf(kind) : undefined;
    const [from, to] = found?.isInverse ? [ends[1], ends[0]] : ends;
    return { source: from, target: to, kindId: found?.id };
  });
  if (problems.length > 0) throw new ApiError('bad_request', problems.join('\n'));
  return { existing, connections: resolved };
}

const noConcept = (place: string, name: string) =>
  `${place}: "${name}" is no concept of this graph, and no id or title of one that exists`;

/** One line of plain letters is as long as its `titleKey`. */
const IS_PLAIN = /^[!-~]+(?: [!-~]+)*$/;

/** Those that the graph may mean. There can be thousands of others, which only cost time. */
function wantedTitles(
  concepts: readonly GivenConcept[],
  connections: readonly GivenConnection[],
  titles: readonly KnownTitle[],
): KnownTitle[] {
  const given = [
    ...concepts.flatMap(({ id = '', title = '' }) => [id, title]),
    ...connections.flatMap(({ source, target }) => [source, target]),
  ];
  const ids = new Set(given);
  const names = new Set(given.map(titleKey));
  const lengths = new Set([...names].map(({ length }) => length));
  const isPossible = (title: string) => lengths.has(title.length) || !IS_PLAIN.test(title);
  return titles.filter(
    ({ id, title }) => ids.has(id) || (isPossible(title) && names.has(titleKey(title))),
  );
}

function findTitles(titles: readonly KnownTitle[], problems: string[]) {
  const byId = new Map(titles.map((it) => [it.id, it]));
  const byName = new Map<string, KnownTitle[]>();
  for (const it of titles) {
    const name = titleKey(it.title);
    const same = byName.get(name);
    if (same) same.push(it);
    else byName.set(name, [it]);
  }
  return {
    withId: (id: string) => byId.get(id),
    withTitle(title: string, place: string) {
      const same = byName.get(titleKey(title)) ?? [];
      if (same.length > 1) {
        const ids = quoted(same.map(({ id }) => id));
        problems.push(
          `${place}: ${ids} have the title "${title}". Send the id of the one you mean`,
        );
      }
      return same[0];
    },
  };
}

/** "A used by B" is the same as "B uses A". */
function findKinds(kinds: readonly RelationshipType[]) {
  const found = new Map<string, { id: Id; isInverse: boolean }>();
  for (const { id, inverseName } of kinds) {
    if (inverseName) found.set(titleKey(inverseName), { id, isInverse: true });
  }
  for (const { id, name } of kinds) found.set(titleKey(name), { id, isInverse: false });
  for (const { id } of kinds) found.set(id, { id, isInverse: false });
  return (kind: string) => found.get(kind) ?? found.get(titleKey(kind));
}
