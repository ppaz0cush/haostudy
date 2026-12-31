import { FileText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { readContent, useWiki } from '@/data';
import { articleLinksIn, articleTitle, withoutTemplates, type Article, type Id } from '@/domain';
import { routes } from '@/navigation';

interface Mention {
  article: Article;
  blockId: Id;
}

async function findMentions(id: Id, articles: Iterable<Article>): Promise<Mention[]> {
  const found = await Promise.all(
    [...articles].map(async (article) => {
      if (article.id === id || !article.documentId) return [];
      const text = await readContent('documents', article.documentId);
      const link = text && articleLinksIn(text.blocks).find((one) => one.id === id);
      return link ? [{ article, blockId: link.blockId }] : [];
    }),
  );
  return found.flat();
}

/** The articles whose texts link to this one. */
export function ArticleMentions({ id }: { id: Id }) {
  const articles = useWiki((state) => state.articles);
  const [mentions, setMentions] = useState<readonly Mention[]>([]);
  useEffect(() => {
    let isCurrent = true;
    findMentions(id, withoutTemplates(articles).values())
      .then((found) => isCurrent && setMentions(found))
      .catch(console.warn);
    return () => {
      isCurrent = false;
    };
  }, [id, articles]);
  if (mentions.length === 0) return null;
  return (
    <section aria-label="Mentioned in" className="mt-4 border-t border-line pt-3">
      <h3 className="mb-1 px-1.5 text-xs font-medium text-fg-faint">Mentioned in</h3>
      {mentions.map(({ article, blockId }) => (
        <Link
          key={article.id}
          to={routes.article(article.id, { blockId })}
          className="flex min-h-7 items-center gap-2 rounded-md px-1.5 py-0.5 text-fg-muted hover:bg-hover hover:text-fg"
        >
          <FileText size={13} aria-hidden className="shrink-0 text-fg-faint" />
          <span className="min-w-0 wrap-anywhere">{articleTitle(article)}</span>
        </Link>
      ))}
    </section>
  );
}
