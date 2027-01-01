/**
 * What the redesign has begun and not finished (docs/redesign/design.md), with the package that finishes it. Tests that compare the app with something else, above all with the
 * tools of AIs, take nothing in here for forgotten, and fail as soon as something in here is there. So whoever finishes something takes its line away.
 */
type Package = 'F1' | 'F2' | 'F3' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'S';
type Plan = Readonly<Record<string, Package>>;

export const NOT_YET = {
  /** Kinds of record, as `TableName` has them, that no AI can read or change. Nothing else in here is about their properties. */
  records: {} as Plan,
  /** Properties of a record of which no AI hears: “concepts.missed”. */
  read: {} as Plan,
  /** Properties of a record that the API cannot change: “concepts.missed”. */
  changed: {} as Plan,
  /** What changes something in src/domain/operations, and has no route. */
  operations: {} as Plan,
  /** Routes that no tool has: “POST /folders”. */
  routes: {} as Plan,
  /** What a route can be asked, and its tool cannot: “POST /concepts typeId”. */
  inputs: {} as Plan,
  /** Filters of a list that only the API has: “concepts: typeIds”. */
  filters: {} as Plan,
  /** What a route answers, and no tool: “GET /concepts: typeId”. */
  answers: {} as Plan,
  /** Pages that no AI knows, as in src/app/router.tsx. */
  pages: { 'folders/:folderId': 'E', practice: 'E' } as Plan,
  /** Names in `routes` (src/navigation) whose address no AI understands. */
  addresses: { folder: 'E', practice: 'E' } as Plan,
  /** Blocks that a feature brings to the editor, and has not brought: those in `BLOCK_KINDS` with `isPluggedIn`. */
  blocks: {} as Plan,
  /** Exports that nobody imports, for `npm run unused` (tools/unused.ts). The package is the first that needs it. */
  unused: {
    openConcept: 'A',
    OpenConceptOptions: 'B',
    openNote: 'B',
    NoteRequest: 'B',
    BlockProps: 'B',
    PageBlock: 'B',
    PageBlockProps: 'B',
    ConceptSection: 'B',
    NewEntry: 'B',
    ValueProps: 'A',
    FieldKind: 'A',
    fieldKindOf: 'A',
    DRAWING_KINDS: 'B',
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
