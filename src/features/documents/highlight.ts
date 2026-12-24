import type { HighlighterCore, LanguageRegistration, ThemedToken } from '@shikijs/core';

type LanguageModule = Promise<{ default: LanguageRegistration[] }>;

/** Languages load one by one when a document first uses them. */
const LANGUAGES: Record<string, () => LanguageModule> = {
  bash: () => import('@shikijs/langs-precompiled/bash'),
  css: () => import('@shikijs/langs-precompiled/css'),
  docker: () => import('@shikijs/langs-precompiled/docker'),
  go: () => import('@shikijs/langs-precompiled/go'),
  graphql: () => import('@shikijs/langs-precompiled/graphql'),
  html: () => import('@shikijs/langs-precompiled/html'),
  http: () => import('@shikijs/langs-precompiled/http'),
  java: () => import('@shikijs/langs-precompiled/java'),
  javascript: () => import('@shikijs/langs-precompiled/javascript'),
  json: () => import('@shikijs/langs-precompiled/json'),
  kotlin: () => import('@shikijs/langs-precompiled/kotlin'),
  lua: () => import('@shikijs/langs-precompiled/lua'),
  properties: () => import('@shikijs/langs-precompiled/properties'),
  proto: () => import('@shikijs/langs-precompiled/proto'),
  python: () => import('@shikijs/langs-precompiled/python'),
  sql: () => import('@shikijs/langs-precompiled/sql'),
  tsx: () => import('@shikijs/langs-precompiled/tsx'),
  typescript: () => import('@shikijs/langs-precompiled/typescript'),
  xml: () => import('@shikijs/langs-precompiled/xml'),
  yaml: () => import('@shikijs/langs-precompiled/yaml'),
};

const ALIASES: Record<string, string> = {
  sh: 'bash',
  shell: 'bash',
  shellscript: 'bash',
  dockerfile: 'docker',
  js: 'javascript',
  jsx: 'tsx',
  kt: 'kotlin',
  protobuf: 'proto',
  py: 'python',
  ts: 'typescript',
  yml: 'yaml',
};

let highlighter: Promise<HighlighterCore> | undefined;

const getHighlighter = () =>
  (highlighter ??= Promise.all([
    import('@shikijs/core'),
    import('@shikijs/engine-javascript'),
    import('@shikijs/themes/github-dark'),
    import('@shikijs/themes/github-light'),
  ]).then(([{ createHighlighterCore }, { createJavaScriptRawEngine }, dark, light]) =>
    createHighlighterCore({
      themes: [dark.default, light.default],
      langs: [],
      engine: createJavaScriptRawEngine(),
    }),
  ));

/** Colored tokens per line, or null when the language is not supported. */
export async function highlightCode(
  code: string,
  language: string,
  theme: 'dark' | 'light',
): Promise<ThemedToken[][] | null> {
  const name = ALIASES[language] ?? language;
  const load = LANGUAGES[name];
  if (!load) return null;
  const core = await getHighlighter();
  if (!core.getLoadedLanguages().includes(name)) await core.loadLanguage(load());
  return core.codeToTokensBase(code, { lang: name, theme: `github-${theme}` });
}
