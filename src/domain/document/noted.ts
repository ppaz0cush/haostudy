import type { DocInline } from '../entities/document';

/** The note of a piece of text. That of a link, when all of its words have the same one. */
export function noteOf(item: DocInline): string | undefined {
  if (item.type === 'text') return item.styles.note || undefined;
  const [first, ...others] = item.content ?? [];
  const note = first?.styles.note || undefined;
  return others.every(({ styles }) => styles.note === note) ? note : undefined;
}

export interface NotedWords {
  note: string | undefined;
  content: DocInline[];
}

/** Neighbors with the same note are one note for the user, although one of them is bold or a link. */
export function groupByNote(content: readonly DocInline[]): NotedWords[] {
  const groups: NotedWords[] = [];
  for (const item of content) {
    const note = noteOf(item);
    const last = groups.at(-1);
    if (last && last.note === note) last.content.push(item);
    else groups.push({ note, content: [item] });
  }
  return groups;
}
