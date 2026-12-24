import type { BoardContent, Catalog, TopicContent } from './content-types';
import catalogData from './content/catalog.yaml';

const byFileName = <T>(modules: Record<string, T>): Record<string, T> =>
  Object.fromEntries(
    Object.entries(modules).map(([path, module]) => [path.replace(/^.*\/|\.\w+$/g, ''), module]),
  );

export const catalog = catalogData as Catalog;

export const topicContents: Record<string, TopicContent> = byFileName(
  import.meta.glob<TopicContent>('./content/topics/*.yaml', { eager: true, import: 'default' }),
);

/** Relations by topic, written as text; see parseRelations. */
export const relationContents: Record<string, string> =
  Object.values(
    import.meta.glob<Record<string, string>>('./content/relations.yaml', {
      eager: true,
      import: 'default',
    }),
  )[0] ?? {};

export const boardContents: BoardContent[] =
  Object.values(
    import.meta.glob<BoardContent[]>('./content/boards.yaml', { eager: true, import: 'default' }),
  )[0] ?? [];

/** SVG sources used by documents through `asset:<file name>` image URLs. */
export const imageContents: Record<string, string> = byFileName(
  import.meta.glob<string>('./content/images/*.svg', {
    eager: true,
    query: '?raw',
    import: 'default',
  }),
);
