import type { Article } from '@/domain';
import { OutlinePlace, OutlineProvider } from '@/features/documents';
import { usePagePassage } from '@/navigation';
import { ArticleHeader, ArticleTitle } from './ArticleHeader';
import { ArticleMentions } from './ArticleMentions';
import { Belongings } from './Outline';
import { useKeptScroll } from './use-kept-scroll';
import { WikiText } from './wiki-text';

/** An article without diagrams: its text has the whole page. */
export function PlainArticle({ article }: { article: Article }) {
  const passage = usePagePassage();
  const { ref, isReturning } = useKeptScroll<HTMLDivElement>('text');
  return (
    <OutlineProvider>
      <div className="flex min-h-0 flex-1 flex-col">
        <ArticleHeader article={article} />
        <div ref={ref} className="@container min-h-0 flex-1 overflow-y-auto">
          <div className="flex gap-10 px-14 pb-24 @max-4xl:flex-col @max-4xl:gap-6 @max-4xl:px-6">
            <article className="mx-auto w-full max-w-(--doc-width) min-w-0 pt-3">
              <ArticleTitle article={article} />
              <WikiText table="articles" id={article.id} passage={isReturning ? null : passage} />
            </article>
            <aside className="w-72 shrink-0 @max-4xl:w-full">
              <OutlinePlace />
              <Belongings id={article.id} />
              <ArticleMentions id={article.id} />
            </aside>
          </div>
        </div>
      </div>
    </OutlineProvider>
  );
}
