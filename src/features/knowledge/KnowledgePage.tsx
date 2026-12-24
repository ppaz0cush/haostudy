import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { ConceptTable } from './ConceptTable';

export function KnowledgePage() {
  useDocumentTitle('Knowledge');
  return <ConceptTable />;
}
