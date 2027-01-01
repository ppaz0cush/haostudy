interface RelationContent {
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
