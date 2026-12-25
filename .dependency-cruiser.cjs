/**
 * Module boundaries. This file is the single source of truth for "who may import whom".
 * `npm run boundaries` enforces it; `npm run boundaries:map` prints the actual module graph.
 *
 *   domain  <-  shared  <-  navigation / data  <-  features/*  <-  app
 *
 * Features talk to each other through URLs (src/navigation). When one feature must render
 * another feature's component, add it to FEATURE_DEPENDENCIES and import its index.ts.
 */
const FEATURE_DEPENDENCIES = {
  topics: [],
  drawings: [],
  documents: ['drawings'],
  'table-views': [],
  'graph-canvas': [],
  settings: ['topics', 'ai-access'],
  'ai-access': ['knowledge', 'drawings'],
  knowledge: ['topics', 'documents', 'table-views'],
  questions: ['topics', 'documents', 'table-views', 'knowledge'],
  boards: ['topics', 'knowledge', 'graph-canvas'],
  exploration: ['knowledge', 'questions', 'graph-canvas'],
  revision: ['topics', 'documents', 'knowledge', 'questions', 'boards'],
};

/** Third-party libraries that must stay replaceable: only the listed folders may import them. */
const LIBRARY_OWNERS = {
  dexie: '^src/data/',
  zod: '^src/data/|^src/shared/lib/',
  '@base-ui/react': '^src/shared/ui/',
  '@tanstack/react-virtual': '^src/shared/ui/',
  '@blocknote/': '^src/features/documents/',
  '@tiptap/': '^src/features/documents/',
  '@shikijs/': '^src/features/documents/',
  '@xyflow/react': '^src/features/(graph-canvas|boards|exploration)/',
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
      ...allowed.map((name) => `^src/features/${name}/index\\.ts$`),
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
      name: 'shared-is-generic',
      severity: 'error',
      from: { path: '^src/shared/' },
      to: { path: '^src/(app|features|data|navigation|mock-data)/' },
    },
    {
      name: 'data-has-no-ui',
      severity: 'error',
      from: { path: '^src/data/', pathNot: '\\.test\\.tsx?$' },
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
      to: { path: '^src/features/[^/]+/', pathNot: '^src/features/[^/]+/(index\\.ts|pages\\.ts)$' },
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
