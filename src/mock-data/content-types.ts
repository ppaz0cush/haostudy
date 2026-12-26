import type { ColorName, Difficulty, LineStyle, NodeShape, Priority, Status } from '@/domain';

export interface Catalog {
  relationshipTypes: Record<
    string,
    { name: string; inverse: string; directed: boolean; color: ColorName; line: LineStyle }
  >;
  topics: Record<string, { name: string; color: ColorName; description: string }>;
  /** topic key -> concept key -> title, or [title, ...extra topic keys] */
  concepts: Record<string, Record<string, string | string[]>>;
  isolated: string[];
}

export interface ConceptContent {
  description: string;
  status?: Status;
  priority?: Priority;
  links?: { title: string; url: string }[];
  /** Markdown body of the concept's document. */
  doc?: string;
}

export interface QuestionContent {
  q: string;
  concepts: string[];
  topics?: string[];
  difficulty: Difficulty;
  priority?: Priority;
  links?: { title: string; url: string }[];
  /** Markdown. Left out for the few questions that have no stored answer yet. */
  answer?: string;
}

export interface TopicContent {
  /** Reading order for the topic's Fundamentals tab. */
  fundamentals: string[];
  concepts: Record<string, ConceptContent>;
  questions: QuestionContent[];
}

export interface BoardContent {
  key: string;
  name: string;
  description: string;
  topics: string[];
  /** Each group is drawn as a cluster around its first concept. */
  groups: { color?: ColorName; shape?: NodeShape; concepts: string[] }[];
}

export interface RelationContent {
  source: string;
  type: string;
  target: string;
  label: string;
}

/**
 * One statement per line: `source > type > target, target, …`. A single target may be followed by
 * `| custom label`.
 */
export function parseRelations(source: string): { relations: RelationContent[]; errors: string[] } {
  const relations: RelationContent[] = [];
  const errors: string[] = [];
  for (const line of source.split('\n')) {
    if (!line.trim()) continue;
    const match =
      /^\s*([\w-]+)\s*>\s*([\w-]+)\s*>\s*([\w-]+(?:\s*,\s*[\w-]+)*)\s*(?:\|\s*(.+?)\s*)?$/.exec(
        line,
      );
    if (!match) {
      errors.push(`Cannot parse relation: "${line.trim()}"`);
      continue;
    }
    const [, from = '', type = '', targets = '', label = ''] = match;
    for (const target of targets.split(',')) {
      relations.push({ source: from, type, target: target.trim(), label });
    }
  }
  return { relations, errors };
}
