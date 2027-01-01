import type { Fields } from '../names';
import type { Route } from '../tool';

/**
 * What no tool does, with the reason. The tests beside it ask for a tool for everything else, and say when something here is not true any more.
 *
 * An AI has to be able to do whatever the user can do in the app, except drawing. So "nobody has made a tool yet" is no reason.
 */

/** Boards and what is on them, drawings, and connections. An AI sees all of it. */
const HE_DRAWS =
  'Only the user draws, because he learns by it (docs/decisions/0017-only-the-user-draws.md)';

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
  // What he has practiced in the past stays as it was.
  'PATCH /reviews/{id}',
  'DELETE /reviews/{id}',
  // He has decided that no AI gets to the pages of Render, which are open to everybody (docs/decisions/0020-render.md).
  'GET /render/pages',
  'POST /render/pages',
  'PATCH /render/pages/{id}',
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
  'POST /workspaces/{id}/links',
  'GET /workspaces/{id}/uses',
  'POST /workspaces/{id}/uses/parts',
  'POST /workspaces/{id}/uses/texts',
  'GET /workspaces/{id}/changes',
  'GET /workspaces/{id}/attachments/{attachmentId}/content',
  'PUT /files/{sha256}',
  'GET /backup/schema',
  'GET /backup/tables/{table}',
  'GET /backup/files/{sha256}',
];

/** Not in the description of the API, because no program can use them: how an open tab connects, for get_screen and navigate. */
export const FOR_OPEN_TABS: readonly string[] = ['POST /open-tab', 'GET /open-tab/{ticket}'];

const partsOfBlocks = [
  'POST /concepts',
  'POST /questions',
  'PUT /documents/{id}',
  'POST /documents/{id}/blocks',
  'PUT /documents/{id}/blocks/{blockId}',
].flatMap((route) =>
  ['type', 'props', 'content', 'children'].map((name) => [
    `${route} ${name}`,
    'A block contains blocks, which not every AI can be told about. So edit_text takes `blocks` as JSON',
  ]),
);
const AS_MARKDOWN = 'A new text is Markdown, and edit_text adds what that cannot say';

const partsOfFilters = ['POST /views', 'PATCH /views/{id}'].flatMap((route) => [
  ...['filter', 'statuses', 'priorities', 'confidences', 'connections'].map((name) => [
    `${route} ${name}`,
    'save_view has an input for each filter, with the names of list_records',
  ]),
  ...['combinator', 'rules', 'field', 'operator', 'value', 'muted'].map((name) => [
    `${route} ${name}`,
    'save_view takes `advanced` as JSON, like list_records',
  ]),
  ...['type', 'days', 'from', 'to'].map((name) => [
    `${route} ${name}`,
    'save_view takes the days of `updated` and `created` as one text, like list_records',
  ]),
]);

/** What a route can be asked, and its tool cannot. */
export const NO_INPUT: Readonly<Record<string, string>> = {
  ...Object.fromEntries(partsOfBlocks),
  ...Object.fromEntries(partsOfFilters),
  'POST /concepts document': 'save_concepts calls the text `markdown`',
  'POST /concepts blocks': AS_MARKDOWN,
  'POST /questions markdown': 'save_questions calls the text `answer`',
  'POST /questions blocks': AS_MARKDOWN,
  'POST /documents/{id}/blocks after': 'edit_text has `blockId` for everything that it does',
  'POST /files sha256': 'Only for more than an AI can send',
  'POST /settings settings':
    'change_settings has an input for each of them, and save_search_template saves what the search can begin with',
  'GET /search partial': 'Only for the app, which asks again by itself until everything is there',
  'GET /concepts/{id} include': 'fetch always has everything that belongs to it',
  'GET /questions/{id} include': 'fetch always has everything that belongs to it',
  'GET /boards/{id} include':
    'fetch and list_records with `kind` board_nodes or board_frames always have it',
};

const AS_TEXT = 'fetch and read_text tell the text itself, and how it goes on';
const AS_ELEMENTS =
  'fetch tells what is drawn, one shape or arrow in each line, and get_file has its picture';

const COUNTED = 'list_ai_activity counts what a job has changed, and names only what there is';
const STAYED = 'undo_ai_job says it about what has stayed';
const NOT_BACK = 'restore says it about what could not come back';

/** What a route answers under a name that no tool has. */
export const NO_OUTPUT: Readonly<Record<string, string>> = {
  isIncomplete: 'search and list_records say it, but only while many new texts are being prepared',
  days: 'The filters of a view are told as list_records takes them, where these are one text',
  document: AS_TEXT,
  answer: AS_TEXT,
  owner: AS_TEXT,
  markdown: AS_TEXT,
  isComplete: AS_TEXT,
  says: 'It is called `reads` everywhere else',
  nodes: 'list_records with `kind` board_nodes has them',
  frames: 'list_records with `kind` board_frames has them',
  elements: AS_ELEMENTS,
  parent: 'fetch tells a mindmap as a list, in which it is the entry above',
  format: AS_ELEMENTS,
  formatVersion: AS_ELEMENTS,
  scene: AS_ELEMENTS,
  files: AS_ELEMENTS,
  plainText: AS_ELEMENTS,
  more: AS_ELEMENTS,
  'connection kind': COUNTED,
  node: COUNTED,
  frame: COUNTED,
  view: COUNTED,
  drawing: COUNTED,
  file: COUNTED,
  setting: COUNTED,
  because: STAYED,
  fields: STAYED,
  excerpts: STAYED,
  neededBy: STAYED,
  needs: NOT_BACK,
  missing: NOT_BACK,
};

/** The test looks into the code whether this is true. */
export const FINDS = 'It only finds, compares or prepares something, and changes nothing by itself';
const FOR_ATTEMPTS =
  'Answering from memory is what the user does himself, with a clock. What he has written then can be read';

/** Which route does what the app does with an operation of src/domain/operations, or why an AI does not need it. */
export const OPERATIONS: Readonly<Record<string, string>> = {
  createConcept: 'POST /concepts',
  updateConcepts: 'PATCH /concepts/{id}',
  setConceptsArchived: 'PATCH /concepts/{id}',
  deleteConcepts: 'DELETE /concepts/{id}',

  createQuestion: 'POST /questions',
  updateQuestions: 'PATCH /questions/{id}',
  linkConcepts: 'PATCH /questions/{id}',
  setQuestionsArchived: 'PATCH /questions/{id}',
  deleteQuestions: 'DELETE /questions/{id}',
  topicsOfConcepts: FINDS,

  recordReview: 'POST /questions/{id}/reviews',
  correctReview: 'PATCH /reviews/{id}',
  takeBackCorrection: 'PATCH /reviews/{id}',
  removeReview: 'DELETE /reviews/{id}',
  isLatestReview: FINDS,
  summarizeReviews: 'Every rating does it by itself',

  beginAttempt: FOR_ATTEMPTS,
  updateAttempt: FOR_ATTEMPTS,
  rateAttempt: FOR_ATTEMPTS,
  deleteAttempts: FOR_ATTEMPTS,
  isUnfinished: FINDS,

  createRelationship: HE_DRAWS,
  updateRelationship: HE_DRAWS,
  changeRelationshipType: HE_DRAWS,
  reverseRelationship: HE_DRAWS,
  deleteRelationships: HE_DRAWS,
  isSameConnection: FINDS,
  indexedDuplicateFinder: FINDS,

  createRelationshipType: 'POST /connection-kinds',
  updateRelationshipType: 'PATCH /connection-kinds/{id}',
  deleteRelationshipType: 'DELETE /connection-kinds/{id}',
  ensureFallbackRelationshipType: 'The app does it when it opens, so that there is always a kind',

  createBoard: HE_DRAWS,
  updateBoard: 'PATCH /boards/{id}',
  setRelationshipsHidden: HE_DRAWS,
  deleteBoard: 'DELETE /boards/{id}',
  addConceptToBoard: HE_DRAWS,
  copyConcepts: FINDS,
  pasteConcepts: HE_DRAWS,
  updateBoardNodes: HE_DRAWS,
  removeNodesFromBoard: HE_DRAWS,
  createFrame: HE_DRAWS,
  updateFrames: HE_DRAWS,
  deleteFrames: HE_DRAWS,
  putInFrame: HE_DRAWS,
  arrangeBoard: HE_DRAWS,

  createTopic: 'POST /topics',
  updateTopic: 'PATCH /topics/{id}',
  deleteTopic: 'DELETE /topics/{id}',

  createSubpage: 'POST /subpages',
  updateSubpage: 'PATCH /subpages/{id}',
  moveSubpage: 'PATCH /subpages/{id}',
  deleteSubpage: 'DELETE /subpages/{id}',
  putOnSubpages: 'PATCH /concepts/{id}',
  subpagesIn: FINDS,
  possibleParents: FINDS,

  setDates: 'PATCH /concepts/{id}',
  findDatesProblem: FINDS,
  lastPlace: FINDS,
  moveBy: FINDS,
  reorder: 'PATCH /topics/{id}',

  createSavedView: 'POST /views',
  updateSavedView: 'PATCH /views/{id}',
  deleteSavedView: 'DELETE /views/{id}',
  plainView: FINDS,
  ensureFirstView: 'Saving a view does it by itself, so that "All" stays',
  firstViewId: FINDS,
  viewsOf: FINDS,
  createTemplate: 'POST /templates',
  updateTemplate: 'PATCH /templates/{id}',
  deleteTemplate: 'DELETE /templates/{id}',
  fitRestored: 'POST /history/{id}/restore',
  adoptText: 'POST /ownerless/{id}/restore',
  repairReferences:
    'Only the app brings together what two tabs have saved. The server checks each change of an AI against everything',
  afterDeletion: FINDS,
  linksOf: FINDS,
  listsOf: FINDS,
};

const IN_ADDRESS = 'It is in the address, and never changes';
const BY_ITSELF = 'It follows from something else';
const NEW_FILE = 'A file never changes. A new one takes its place';

const drawn = (...fields: string[]) =>
  Object.fromEntries(fields.map((field) => [field, HE_DRAWS] as const));

/** The fields that an AI is told about, and that nobody can change over the API. */
export const NOT_CHANGEABLE: Fields = {
  concepts: { archivedAt: 'It is changed with `archived`' },
  questions: {
    archivedAt: 'It is changed with `archived`',
    lastReviewedAt: BY_ITSELF,
    reviewCount: BY_ITSELF,
  },
  relationships: drawn('sourceId', 'targetId', 'typeId', 'directed', 'label'),
  boards: drawn('drawingIds', 'isMindmap', 'hiddenRelationshipIds'),
  boardFrames: drawn('boardId', 'title', 'x', 'y', 'width', 'height', 'color'),
  boardNodes: {
    ...drawn('boardId', 'conceptId', 'x', 'y', 'width', 'height'),
    ...drawn('shape', 'color', 'frameId'),
  },
  questionReviews: {
    questionId: IN_ADDRESS,
    reviewedAt: BY_ITSELF,
    previousConfidence: BY_ITSELF,
  },
  attempts: {
    questionId: FOR_ATTEMPTS,
    reviewId: FOR_ATTEMPTS,
    plannedMinutes: FOR_ATTEMPTS,
    seconds: FOR_ATTEMPTS,
  },
  savedViews: { subpageIds: 'It stays on the page for which it was saved (`subpageId`)' },
  drawings: {
    content: HE_DRAWS,
    preview: 'The app makes the picture itself',
    conflicts: 'Only the user decides which of two versions stays',
  },
  attachments: { name: NEW_FILE, mimeType: NEW_FILE, size: NEW_FILE, sha256: NEW_FILE },
};
