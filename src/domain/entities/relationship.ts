import type { ColorName, Id, Timestamps } from './common';

export const LINE_STYLES = ['solid', 'dashed', 'dotted'] as const;
export type LineStyle = (typeof LINE_STYLES)[number];

/** A user-configurable kind of connection, for example "uses" / "used by". */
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

/** “A question asks about a concept”, in Tech. */
export const ASKS_ABOUT_ID = 'rlt_asks-about';

/** A global connection between two concepts. Boards draw it; they never own it. */
export interface Relationship extends Timestamps {
  id: Id;
  sourceId: Id;
  targetId: Id;
  typeId: Id;
  directed: boolean;
  /** Overrides the type's name when not empty. */
  label: string;
  /** What the user has noted on it, in Tech and Life. Every graph that shows it has it. */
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
