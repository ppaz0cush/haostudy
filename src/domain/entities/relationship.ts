import type { ColorName, Id, Timestamps } from './common';

export const LINE_STYLES = ['solid', 'dashed', 'dotted'] as const;
export type LineStyle = (typeof LINE_STYLES)[number];

/** A kind of line, for example "uses" / "used by". The user can change all of them. */
export interface RelationshipType extends Timestamps {
  id: Id;
  name: string;
  /** Wording when the connection is read from the target's side. */
  inverseName: string;
  directed: boolean;
  color: ColorName;
  line: LineStyle;
  order: number;
}

/** The type that always exists and that connections fall back to when their type is deleted. */
export const FALLBACK_RELATIONSHIP_TYPE_ID = 'rlt_related';

/** A question asks about a concept. Only Tech has this kind, and only the user makes lines of it. */
export const ASKS_ABOUT_ID = 'rlt_asks-about';

/** Whether Tech and Life both have this kind, and every change of it is one in both (docs/decisions/0026-shared-kinds.md). */
export const isSharedKind = (id: Id): boolean => id !== ASKS_ABOUT_ID;

/** A line between two concepts. Every knowledge graph that has both shows it, and none of them owns it. */
export interface Relationship extends Timestamps {
  id: Id;
  sourceId: Id;
  targetId: Id;
  typeId: Id;
  directed: boolean;
  /** Overrides the type's name when not empty. */
  label: string;
  /** What the user has noted on it. Every graph that shows it has it. */
  note: string;
}

/** How a connection reads from one side, e.g. "uses" or "used by". */
export function connectionPhrase(
  { label, directed }: Pick<Relationship, 'label' | 'directed'>,
  type: Pick<RelationshipType, 'name' | 'inverseName'> | undefined,
  outgoing: boolean,
): string {
  if (label && outgoing) return label;
  if (!type) return 'related to';
  return outgoing || !directed ? type.name : type.inverseName;
}
