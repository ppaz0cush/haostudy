/**
 * What the redesign has begun and not finished (docs/redesign/design.md), with the package that finishes it. Tests take nothing in here for forgotten,
 * and fail as soon as something in here is there. So whoever finishes something takes its line away.
 */
type Package = 'F1' | 'F2' | 'F3' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'S';
type Plan = Readonly<Record<string, Package>>;

export const NOT_YET = {
  /** Blocks that a feature brings to the editor, and has not brought: those in `BLOCK_KINDS` with `isPluggedIn`. */
  blocks: {} as Plan,
  /** Exports that nobody imports, for `npm run unused` (tools/unused.ts). The package is the first that needs it. */
  unused: {
    openConcept: 'A',
    OpenConceptOptions: 'B',
    NoteRequest: 'B',
    definePageBlock: 'B',
    BlockProps: 'B',
    PageBlockProps: 'B',
    ValueProps: 'A',
    FieldKind: 'A',
    fieldKindOf: 'A',
    OFFERED_DRAWINGS: 'B',
    DrawingKind: 'B',
    TableAction: 'D',
    ShownTableView: 'D',
    startPractice: 'D',
  } as Plan,
};

/** What is missing and not planned, and what is planned and not missing. Both have to be empty, as in `AS_PLANNED`. */
export function compareWithPlan(
  part: keyof typeof NOT_YET,
  missing: readonly string[],
): { forgotten: string[]; finished: string[] } {
  const planned = Object.keys(NOT_YET[part]);
  return {
    forgotten: missing.filter((name) => !planned.includes(name)),
    finished: planned.filter((name) => !missing.includes(name)),
  };
}

/** “finished” is what has to go from `NOT_YET`. */
export const AS_PLANNED = { forgotten: [], finished: [] };
