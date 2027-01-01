import type { Fields } from '../names';
import type { Route } from '../tool';

/**
 * What no tool does, with the reason. The tests beside it ask for a tool for everything else, and say when something here is not true any more.
 *
 * An AI has to be able to do whatever the user can do in the app, except drawing. So "nobody has made a tool yet" is no reason.
 */

/** Drawings, and the lines between concepts with their kinds. An AI sees all of it. */
const HE_DRAWS = 'Only the user draws and makes lines (docs/decisions/0017-only-the-user-draws.md)';

/** Only he may do this, signed in with his password. The server refuses it to everybody else, and the test tries that. */
export const ONLY_THE_USER: readonly Route[] = [
  // His password, and who has access.
  'POST /account/password',
  'POST /account/sign-out',
  'GET /account/access',
  'PATCH /account/access/{id}',
  'DELETE /account/access/{id}',
  'POST /account/keys',
  // Deleting for good, and replacing all data.
  'POST /workspaces/{id}/trash/purge',
  'POST /workspaces/{id}/activate',
  'DELETE /workspaces/{id}',
  // How the app saves. It could change everything, also what is not allowed.
  'POST /workspaces/{id}/changes',
  // Only he makes something public, and nobody else reads what is (docs/model.md, “Sharing”).
  'GET /sharing',
  'PUT /sharing/{id}',
  'DELETE /sharing/{id}',
  // He has decided that no AI gets to the pages of Render, which are open to everybody (docs/decisions/0020-render.md).
  'GET /render/pages',
  'POST /render/pages',
  'PATCH /render/pages/{id}',
  'POST /render/open',
  'DELETE /render/pages/{id}',
];

/** How the app itself signs in, keeps up with the server and makes backups. Tools have what the user sees of it. */
export const ONLY_THE_APP: readonly Route[] = [
  'GET /health',
  'GET /account',
  'POST /account/sign-in',
  'POST /account/set-up',
  // The page on which he lets an AI in. Each time, it needs his password.
  'POST /account/connect',
  'GET /workspace',
  'POST /workspaces',
  'POST /workspaces/{id}/import',
  'GET /workspaces/{id}/records/{table}',
  'GET /workspaces/{id}/records/{table}/{recordId}',
  'POST /workspaces/{id}/lookup',
  'GET /workspaces/{id}/uses',
  'POST /workspaces/{id}/uses/parts',
  'POST /workspaces/{id}/uses/texts',
  'GET /workspaces/{id}/changes',
  'GET /workspaces/{id}/records/documents/{recordId}/versions/{revision}/drawings',
  'GET /workspaces/{id}/attachments/{attachmentId}/content',
  'PUT /files/{sha256}',
  'GET /backup/schema',
  'GET /backup/tables/{table}',
  'GET /backup/files/{sha256}',
];

const partsOfBlocks = [
  'POST /concepts',
  'PUT /documents/{id}',
  'POST /documents/{id}/blocks',
  'PUT /documents/{id}/blocks/{blockId}',
].flatMap((route) =>
  ['type', 'props', 'content', 'children'].map((name) => [
    `${route} ${name}`,
    'A block contains blocks, which not every AI can be told about. So edit_text takes `blocks` as JSON',
  ]),
);
const HIS_DRAWINGS = 'Only the user brings back how something was drawn';
const AS_MARKDOWN = 'A new text is Markdown, and edit_text adds what that cannot say';

/** What a route can be asked, and its tool cannot. */
export const NO_INPUT: Readonly<Record<string, string>> = {
  ...Object.fromEntries(partsOfBlocks),
  'POST /concepts document': 'save_concepts calls the text `markdown`',
  'POST /concepts blocks': AS_MARKDOWN,
  'POST /documents/{id}/blocks after': 'edit_text has `blockId` for everything that it does',
  'POST /files sha256': 'Only for more than an AI can send',
  'POST /settings settings': 'change_settings has an input for each of them',
  'POST /documents/{id}/restore drawings': HIS_DRAWINGS,
  'POST /documents/{id}/restore drawnAt': HIS_DRAWINGS,
  'GET /search partial': 'Only for the app, which asks again by itself until everything is there',
  'GET /concepts/{id} include': 'fetch always has everything that belongs to it',
};

const AS_TEXT = 'fetch and read_text tell the text itself, and how it goes on';
const AS_ELEMENTS =
  'fetch tells what is drawn, with what connects it, and get_file has its picture';

const WHEN_SET = 'A table view says only the filters that it has';
const WHEN_ANY = 'get_overview leaves out what there is none of';
const COUNTED = 'list_ai_activity counts what a job has changed, and names only what there is';
const STAYED = 'undo_ai_job says it about what has stayed';
const NOT_BACK = 'restore says it about what could not come back';

/** What a route answers under a name that no tool has. */
export const NO_OUTPUT: Readonly<Record<string, string>> = {
  isIncomplete: 'search and list_records say it, but only while many new texts are being prepared',
  document: AS_TEXT,
  owner: AS_TEXT,
  markdown: AS_TEXT,
  isComplete: AS_TEXT,
  says: 'It is called `reads` everywhere else',
  sourceId: 'get_graph says a line as a sentence with both names',
  targetId: 'get_graph says a line as a sentence with both names',
  as: 'fetch says it of a concept that is in a drawing',
  drawingId: 'fetch says it of a concept that is in a drawing',
  elements: AS_ELEMENTS,
  parent: 'fetch tells a mindmap as a list, in which it is the entry above',
  format: AS_ELEMENTS,
  formatVersion: AS_ELEMENTS,
  scene: AS_ELEMENTS,
  files: AS_ELEMENTS,
  plainText: AS_ELEMENTS,
  more: AS_ELEMENTS,
  words: AS_ELEMENTS,
  inside: AS_ELEMENTS,
  linkTo: AS_ELEMENTS,
  x: AS_ELEMENTS,
  y: AS_ELEMENTS,
  choice: COUNTED,
  folder: COUNTED,
  'table view': COUNTED,
  'kind of line': COUNTED,
  drawing: COUNTED,
  file: COUNTED,
  setting: COUNTED,
  no: WHEN_ANY,
  partly: WHEN_ANY,
  good: WHEN_ANY,
  descending: 'A table view says it only of a column for which it is so',
  topicMatch: WHEN_SET,
  updated: WHEN_SET,
  created: WHEN_SET,
  practiced: WHEN_SET,
  where: WHEN_SET,
  advanced: WHEN_SET,
  operator: WHEN_SET,
  muted: WHEN_SET,
  because: STAYED,
  fields: STAYED,
  excerpts: STAYED,
  neededBy: STAYED,
  needs: NOT_BACK,
  missing: NOT_BACK,
  undo: 'restore says it about an earlier text',
  drawings: HIS_DRAWINGS,
  drawnAt: HIS_DRAWINGS,
};

/** The test looks into the code whether this is true. */
export const FINDS = 'It only finds, compares or prepares something, and changes nothing by itself';
const HIS_PRACTICE =
  'What he has practiced in the past stays as it was for everybody else. He corrects it in the app';

/** Which route does what the app does with an operation of src/domain/operations, or why an AI does not need it. */
export const OPERATIONS: Readonly<Record<string, string>> = {
  createConcept: 'POST /concepts',
  makeConcept: 'POST /concepts',
  updateConcepts: 'PATCH /concepts/{id}',
  deleteConcepts: 'DELETE /concepts/{id}',
  setValue: 'PATCH /concepts/{id}',
  setDates: 'PATCH /concepts/{id}',
  findDatesProblem: FINDS,
  fitNames: 'Whatever makes, renames or brings back a concept does it by itself',

  recordResult: 'POST /concepts/{id}/results',
  correctResult: HIS_PRACTICE,
  correctPracticedAt: HIS_PRACTICE,
  takeBackCorrectedResult: HIS_PRACTICE,
  takeBackResult: HIS_PRACTICE,
  summarizeResults: 'Every result does it by itself',
  lastResultOf: FINDS,
  isLastResult: FINDS,
  findPracticedProblem: FINDS,

  createRelationship: HE_DRAWS,
  updateRelationship: HE_DRAWS,
  changeRelationshipType: HE_DRAWS,
  reverseRelationship: HE_DRAWS,
  deleteRelationships: HE_DRAWS,
  createRelationshipType: HE_DRAWS,
  updateRelationshipType: HE_DRAWS,
  deleteRelationshipType: HE_DRAWS,
  ensureFallbackRelationshipType: 'The app does it when it opens, so that there is always a kind',
  isSameConnection: FINDS,
  indexedDuplicateFinder: FINDS,

  createTopic: 'POST /topics',
  updateTopic: 'PATCH /topics/{id}',
  moveTopic: 'PATCH /topics/{id}',
  deleteTopic: 'DELETE /topics/{id}',

  createField: 'POST /fields',
  updateField: 'PATCH /fields/{id}',
  deleteField: 'DELETE /fields/{id}',
  createChoice: 'PATCH /fields/{id}',
  updateChoice: 'PATCH /fields/{id}',
  deleteChoice: 'DELETE /choices/{id}',
  choicesOf: FINDS,

  createFolder: 'POST /folders',
  renameFolder: 'PATCH /folders/{id}',
  moveFolder: 'PATCH /folders/{id}',
  deleteFolder: 'DELETE /folders/{id}',

  createTableView: 'POST /table-views',
  duplicateTableView: 'POST /table-views',
  updateTableView: 'PATCH /table-views/{id}',
  moveTableView: 'PATCH /table-views/{id}',
  deleteTableView: 'DELETE /table-views/{id}',
  tableViewsIn: FINDS,

  lastPlace: FINDS,
  moveBy: FINDS,
  reorder: 'PATCH /topics/{id}',

  fitRestored: 'POST /history/{id}/restore',
  adoptText: 'POST /ownerless/{id}/restore',
  repairReferences:
    'Only the app brings together what two tabs have saved. The server checks each change of an AI against everything',
  afterDeletion: FINDS,
  linksOf: FINDS,
  listsOf: FINDS,
};

const BY_ITSELF = 'It follows from something else';
const NEW_FILE = 'A file never changes. A new one takes its place';
const ONLY_HE = 'Only the user fills it in';
const FOR_EVER = 'It never changes';

const drawn = (...fields: string[]) =>
  Object.fromEntries(fields.map((field) => [field, HE_DRAWS] as const));

/** The fields that an AI is told about, and that nobody can change over the API. */
export const NOT_CHANGEABLE: Fields = {
  concepts: {
    status: ONLY_HE,
    missed: ONLY_HE,
    lastResult: BY_ITSELF,
    practicedAt: BY_ITSELF,
    practiceCount: BY_ITSELF,
  },
  relationships: drawn('sourceId', 'targetId', 'typeId', 'directed', 'label', 'note'),
  relationshipTypes: drawn('name', 'inverseName', 'directed', 'color', 'line', 'order'),
  choices: { fieldId: FOR_EVER },
  practiceResults: {
    conceptId: 'It is in the address, and never changes',
    practicedAt: BY_ITSELF,
    previousRating: BY_ITSELF,
  },
  drawings: {
    content: HE_DRAWS,
    preview: 'The app makes the picture itself',
    conflicts: 'Only the user decides which of two versions stays',
  },
  attachments: { name: NEW_FILE, mimeType: NEW_FILE, size: NEW_FILE, sha256: NEW_FILE },
};
