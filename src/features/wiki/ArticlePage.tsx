import { FileText } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { useWiki } from '@/data';
import { articleTitle, diagramsOf } from '@/domain';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { ArticleView } from './ArticleView';

export function ArticlePage() {
  const navigate = useNavigate();
  const { articleId = '' } = useParams();
  const article = useWiki((state) => state.articles.get(articleId));
  const diagrams = useWiki((state) => state.diagrams);
  useDocumentTitle(article && articleTitle(article));
  if (!article) {
    return (
      <EmptyState
        icon={FileText}
        title="This article no longer exists"
        action={<Button onClick={() => void navigate(routes.articles)}>All articles</Button>}
        className="flex-1"
      />
    );
  }
  return (
    <ArticleView
      key={articleId}
      article={article}
      diagrams={diagramsOf(diagrams.values(), articleId)}
    />
  );
}
