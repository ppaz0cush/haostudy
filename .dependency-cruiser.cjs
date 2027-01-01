/**
 * Module boundaries. This file is the single source of truth for "who may import whom".
 * `npm run boundaries` enforces it; `npm run boundaries:map` prints the actual module graph.
 *
 *   domain  <-  contract  <-  shared  <-  navigation / data  <-  features/*  <-  app
 *   domain  <-  contract  <-  server
 *
 * Features talk to each other through URLs (src/navigation). When one feature must render
 * another feature's component, add it to FEATURE_DEPENDENCIES and import its index.ts.
 */
const FEATURE_DEPENDENCIES = {
  account: [],
  'ai-activity': ['documents', 'history'],
  concepts: ['documents', 'drawings', 'fields', 'history', 'notes', 'reading'],
  connect: ['account'],
  documents: ['drawings', 'notes'],
  drawings: ['graph-canvas', 'notes'],
  exploration: ['concepts', 'drawings', 'graph-canvas'],
  fields: [],
  'graph-canvas': [],
  history: ['documents', 'drawings'],
  mermaid: ['documents'],
  notes: [],
  practice: ['concepts', 'documents', 'fields', 'tables'],
  reading: ['documents'],
  render: [],
  search: ['fields'],
  // The page “How it works” shows what the others have.
  settings: ['account', 'documents', 'drawings', 'fields', 'practice'],
  tables: ['concepts', 'documents', 'fields'],
};

/** Third-party libraries that must stay replaceable: only the listed folders may import them. */
const LIBRARY_OWNERS = {
  zod: '^src/(contract|data)/|^src/shared/lib/',
  '@base-ui/react': '^src/shared/ui/',
  '@tanstack/react-virtual': '^src/shared/ui/',
  '@blocknote/': '^src/features/(documents|notes)/',
  '@tiptap/': '^src/features/(documents|notes)/',
  '@shikijs/': '^src/features/documents/',
  '@xyflow/react': '^src/features/(graph-canvas|exploration|drawings/(mindmap|graph))/',
  '@excalidraw/': '^src/features/drawings/excalidraw/',
  '@dagrejs/dagre': '^src/features/graph-canvas/',
};

const featureRules = Object.entries(FEATURE_DEPENDENCIES).map(([feature, allowed]) => ({
  name: `feature-${feature}`,
  comment: `features/${feature} may only use: ${allowed.join(', ') || 'no other feature'}`,
  severity: 'error',
  from: { path: `^src/features/${feature}/` },
  to: {
    path: '^src/features/',
    pathNot: [
      `^src/features/${feature}/`,
      ...allowed.map((name) => `^src/features/${name}/(index|reader)\\.ts$`),
    ],
  },
}));

const libraryRules = Object.entries(LIBRARY_OWNERS).map(([library, owner]) => ({
  name: `library-${library.replace(/[^a-z-]/g, '')}`,
  comment: `${library} is wrapped by ${owner}`,
  severity: 'error',
  from: { path: '^src/', pathNot: [owner, '\\.test\\.tsx?$'] },
  to: { path: `node_modules/${library}` },
}));

module.exports = {
  forbidden: [
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'domain-is-pure',
      comment: 'Domain code has no framework, storage or library dependency.',
      severity: 'error',
      from: { path: '^src/domain/', pathNot: '\\.test\\.ts$' },
      to: { pathNot: '^src/domain/' },
    },
    {
      name: 'contract-is-for-both-sides',
      comment: 'The app and the server share it, so it only knows the domain.',
      severity: 'error',
      from: { path: '^src/contract/' },
      to: { path: '^(src|server)/', pathNot: '^src/(contract|domain)/' },
    },
    {
      name: 'server-is-separate',
      comment: 'The server shares the rules and the contract with the app, and nothing else.',
      severity: 'error',
      from: { path: '^server/', pathNot: '^server/testing/' },
      to: { path: '^src/', pathNot: '^src/(contract|domain)/' },
    },
    {
      name: 'app-does-not-know-the-server',
      comment: 'They talk through the API only. Tests may start a server.',
      severity: 'error',
      from: { path: '^src/', pathNot: '\\.test\\.tsx?$|/testing' },
      to: { path: '^server/' },
    },
    {
      name: 'shared-is-generic',
      severity: 'error',
      from: { path: '^src/shared/' },
      to: { path: '^src/(app|features|data|navigation|mock-data|contract)/' },
    },
    {
      name: 'data-has-no-ui',
      severity: 'error',
      from: { path: '^src/data/', pathNot: '\\.test\\.tsx?$|/testing' },
      to: { path: '^src/(app|features|navigation|mock-data|shared/ui)/' },
    },
    {
      name: 'navigation-is-low-level',
      severity: 'error',
      from: { path: '^src/navigation/' },
      to: { path: '^src/(app|features|data|mock-data)/' },
    },
    {
      name: 'mock-data-only-uses-domain',
      severity: 'error',
      from: { path: '^src/mock-data/', pathNot: '\\.test\\.ts$' },
      to: { path: '^src/', pathNot: '^src/(domain|mock-data)/' },
    },
    {
      name: 'features-do-not-use-app',
      severity: 'error',
      from: { path: '^src/features/' },
      to: { path: '^src/app/' },
    },
    {
      name: 'app-uses-public-feature-api',
      severity: 'error',
      from: { path: '^src/app/' },
      to: {
        path: '^src/features/[^/]+/',
        pathNot: '^src/features/[^/]+/(index|pages|reader)\\.ts$',
      },
    },
    {
      name: 'reader-knows-nothing-of-the-app',
      comment:
        'The page for strangers is small, and must never know the store, the sign-in or the editors. Features have a reader.ts for it.',
      severity: 'error',
      from: { path: '^src/reader\\.tsx$' },
      to: {
        path: '^src/(data|navigation|shared/preferences)/|^src/features/account/|node_modules/(@blocknote|@tiptap|react-router)/',
        reachable: true,
      },
    },
    {
      name: 'page-script-is-alone',
      comment:
        'It goes into pages that are not the app, runs before everything else there, and has to be small. It shares one thing with the server: how two changes are brought together.',
      severity: 'error',
      from: { path: '^src/page-script/', pathNot: '\\.test\\.tsx?$' },
      to: { pathNot: '^src/(page-script/|domain/remembered\\.ts$)' },
    },
    {
      name: 'nobody-uses-the-page-script',
      comment: 'The server gets it as a text, from `virtual:page-script`.',
      severity: 'error',
      from: { pathNot: '^src/page-script/' },
      to: { path: '^src/page-script/' },
    },
    ...featureRules,
    ...libraryRules,
  ],
  options: {
    tsConfig: { fileName: 'tsconfig.app.json' },
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '\\.(css|yaml)$' },
  },
};
