import type { Fields } from '../names';
import type { Route } from '../tool';

/**
 * What no tool does, with the reason. The tests beside it ask for a tool for everything else, and say when something here is not true any more.
 *
 * An AI has to be able to do whatever the user can do in the app. So "nobody has made a tool yet" is no reason, except for what is planned in
 * openspec/changes/add-ai-connection.
 */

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
  'GET /workspaces/{id}/changes',
  'GET /workspaces/{id}/attachments/{attachmentId}/content',
  'PUT /files/{sha256}',
  'GET /backup/schema',
  'GET /backup/tables/{table}',
  'GET /backup/files/{sha256}',
];

/** Not in the description of the API, because no program can use them: how an open tab connects, for get_screen and navigate. */
export const FOR_OPEN_TABS: readonly string[] = ['POST /open-tab', 'GET /open-tab/{ticket}'];

/**
 * What step 2 adds: everything that changes something. Whoever makes a tool takes away what it covers. When nothing is left, this goes,
 * and nothing may ever be put here again.
 */
export const LATER: readonly Route[] = [
  // save_topic, save_subpage, save_connection_kind, save_board
  'POST /topics',
  'PATCH /topics/{id}',
  'POST /subpages',
  'PATCH /subpages/{id}',
  'POST /connection-kinds',
  'PATCH /connection-kinds/{id}',
  'POST /boards',
  'PATCH /boards/{id}',
  'POST /boards/{id}/nodes',
  'PATCH /boards/{id}/nodes',
  'DELETE /boards/{id}/nodes/{conceptId}',
  // save_concepts, save_questions, save_connections
  'POST /concepts',
  'PATCH /concepts/{id}',
  'POST /questions',
  'PATCH /questions/{id}',
  'POST /connections',
  'PATCH /connections/{id}',
  // edit_text
  'PUT /documents/{id}',
  'POST /documents/{id}/blocks',
  'PUT /documents/{id}/blocks/{blockId}',
  'DELETE /documents/{id}/blocks/{blockId}',
  // record_practice, upload_file, change_settings
  'POST /questions/{id}/reviews',
  'POST /files',
  'POST /settings',
  // delete_records
  'DELETE /topics/{id}',
  'DELETE /subpages/{id}',
  'DELETE /connection-kinds/{id}',
  'DELETE /boards/{id}',
  'DELETE /concepts/{id}',
  'DELETE /questions/{id}',
  'DELETE /connections/{id}',
];

/** What a route can be asked, and its tool cannot. */
export const NO_INPUT: Readonly<Record<string, string>> = {
  'GET /search titles': 'Only for the app, which knows all titles and finds those by itself',
  'GET /search partial': 'Only for the app, which asks again by itself until everything is there',
  'GET /concepts/{id} include': 'fetch always has everything that belongs to it',
  'GET /questions/{id} include': 'fetch always has everything that belongs to it',
  'GET /boards/{id} include': 'fetch and list_records with `kind` board_nodes always have it',
};

const AS_TEXT = 'fetch and read_text tell the text itself, and how it goes on';
const AS_WORDS =
  'fetch tells the words, boxes and arrows of a drawing, and get_file has its picture';

/** What a route answers under a name that no tool has. */
export const NO_OUTPUT: Readonly<Record<string, string>> = {
  isIncomplete: 'search and list_records say it, but only while many new texts are being prepared',
  version: 'Only needed to change something over the API. A tool compares it by itself',
  document: AS_TEXT,
  answer: AS_TEXT,
  owner: AS_TEXT,
  markdown: AS_TEXT,
  isComplete: AS_TEXT,
  says: 'It is called `reads` everywhere else',
  nodes: 'list_records with `kind` board_nodes has them',
  format: AS_WORDS,
  formatVersion: AS_WORDS,
  scene: AS_WORDS,
  files: AS_WORDS,
  plainText: AS_WORDS,
};

/** The test looks into the code whether this is true. */
export const FINDS = 'It only finds, compares or prepares something, and changes nothing by itself';
const FOR_ATTEMPTS =
  'Answering from memory is what the user does himself, with a clock. What he has written then can be read';
const STEP_3 = 'Comes in step 3: templates, saved views, drawings and restoring';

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

  createRelationship: 'POST /connections',
  updateRelationship: 'PATCH /connections/{id}',
  changeRelationshipType: 'PATCH /connections/{id}',
  reverseRelationship: 'PATCH /connections/{id}',
  deleteRelationships: 'DELETE /connections/{id}',
  isSameConnection: FINDS,
  indexedDuplicateFinder: FINDS,

  createRelationshipType: 'POST /connection-kinds',
  updateRelationshipType: 'PATCH /connection-kinds/{id}',
  deleteRelationshipType: 'DELETE /connection-kinds/{id}',
  ensureFallbackRelationshipType: 'The app does it when it opens, so that there is always a kind',

  createBoard: 'POST /boards',
  updateBoard: 'PATCH /boards/{id}',
  setRelationshipsHidden: 'PATCH /boards/{id}',
  deleteBoard: 'DELETE /boards/{id}',
  addConceptToBoard: 'POST /boards/{id}/nodes',
  updateBoardNodes: 'PATCH /boards/{id}/nodes',
  removeNodesFromBoard: 'DELETE /boards/{id}/nodes/{conceptId}',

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

  createSavedView: STEP_3,
  updateSavedView: STEP_3,
  deleteSavedView: STEP_3,
  firstViewId: FINDS,
  viewsOf: FINDS,
  createTemplate: STEP_3,
  updateTemplate: STEP_3,
  deleteTemplate: STEP_3,
  fitRestored: STEP_3,
  repairReferences: STEP_3,
  afterDeletion: FINDS,
  linksOf: FINDS,
};

const IN_ADDRESS = 'It is in the address, and never changes';
const BY_ITSELF = 'It follows from something else';
const NEW_FILE = 'A file never changes. A new one takes its place';

/** The fields that an AI is told about, and that nobody can change over the API. */
export const NOT_CHANGEABLE: Fields = {
  concepts: { archivedAt: 'It is changed with `archived`' },
  questions: {
    archivedAt: 'It is changed with `archived`',
    lastReviewedAt: BY_ITSELF,
    reviewCount: BY_ITSELF,
  },
  boardNodes: { boardId: IN_ADDRESS },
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
  savedViews: { scope: STEP_3, name: STEP_3, filter: STEP_3, subpageIds: STEP_3 },
  templates: { name: STEP_3 },
  drawings: {
    content: STEP_3,
    preview: STEP_3,
    conflicts: STEP_3,
  },
  attachments: { name: NEW_FILE, mimeType: NEW_FILE, size: NEW_FILE, sha256: NEW_FILE },
};
