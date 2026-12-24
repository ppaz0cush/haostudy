import type { HighlighterGeneric, LanguageInput, ThemedToken } from '@shikijs/core';

/**
 * Languages offered for code blocks. Each one is a separate chunk that loads when a document
 * first uses it. To add a language, add one line.
 */
export const CODE_LANGUAGES = {
  text: { name: 'Plain text', aliases: ['txt', 'plain'] },
  bash: { name: 'Bash', aliases: ['sh', 'shell', 'shellscript', 'zsh', 'redis'] },
  css: { name: 'CSS' },
  docker: { name: 'Dockerfile', aliases: ['dockerfile'] },
  go: { name: 'Go' },
  graphql: { name: 'GraphQL' },
  html: { name: 'HTML' },
  http: { name: 'HTTP' },
  java: { name: 'Java' },
  javascript: { name: 'JavaScript', aliases: ['js', 'jsx'] },
  json: { name: 'JSON' },
  kotlin: { name: 'Kotlin', aliases: ['kt'] },
  lua: { name: 'Lua' },
  properties: { name: 'Properties', aliases: ['ini', 'conf'] },
  proto: { name: 'Protocol Buffers', aliases: ['protobuf'] },
  python: { name: 'Python', aliases: ['py'] },
  sql: { name: 'SQL' },
  typescript: { name: 'TypeScript', aliases: ['ts'] },
  tsx: { name: 'TSX' },
  xml: { name: 'XML' },
  yaml: { name: 'YAML', aliases: ['yml'] },
} as const satisfies Record<string, { name: string; aliases?: readonly string[] }>;

type Language = Exclude<keyof typeof CODE_LANGUAGES, 'text'>;

const GRAMMARS: Record<Language, LanguageInput> = {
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
  typescript: () => import('@shikijs/langs-precompiled/typescript'),
  tsx: () => import('@shikijs/langs-precompiled/tsx'),
  xml: () => import('@shikijs/langs-precompiled/xml'),
  yaml: () => import('@shikijs/langs-precompiled/yaml'),
};

/** Maps aliases to language keys. Unknown languages are shown as plain text. */
export function resolveLanguage(name: string): keyof typeof CODE_LANGUAGES {
  const wanted = name.toLowerCase();
  for (const [key, language] of Object.entries(CODE_LANGUAGES)) {
    const aliases: readonly string[] = 'aliases' in language ? language.aliases : [];
    if (key === wanted || aliases.includes(wanted)) return key as keyof typeof CODE_LANGUAGES;
  }
  return 'text';
}

let highlighter: Promise<HighlighterGeneric<Language, 'github-dark' | 'github-light'>> | undefined;

/** One highlighter for the reader and the editor. */
export const getHighlighter = () =>
  (highlighter ??= Promise.all([
    import('@shikijs/core'),
    import('@shikijs/engine-javascript'),
  ]).then(([{ createBundledHighlighter }, { createJavaScriptRawEngine }]) =>
    createBundledHighlighter({
      langs: GRAMMARS,
      themes: {
        'github-dark': () => import('@shikijs/themes/github-dark'),
        'github-light': () => import('@shikijs/themes/github-light'),
      },
      engine: () => createJavaScriptRawEngine(),
    })({ langs: [], themes: ['github-dark', 'github-light'] }),
  ));

/** Colored tokens per line, or null for plain text. */
export async function highlightCode(
  code: string,
  language: string,
  theme: 'dark' | 'light',
): Promise<ThemedToken[][] | null> {
  const lang = resolveLanguage(language);
  if (lang === 'text') return null;
  const core = await getHighlighter();
  if (!core.getLoadedLanguages().includes(lang)) await core.loadLanguage(lang);
  return core.codeToTokensBase(code, { lang, theme: `github-${theme}` });
}
