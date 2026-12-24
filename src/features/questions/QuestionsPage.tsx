import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { QuestionTable } from './QuestionTable';

export function QuestionsPage() {
  useDocumentTitle('Questions');
  return <QuestionTable />;
}
