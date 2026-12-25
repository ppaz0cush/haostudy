import { Ellipsis } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { useConcept } from '@/data';
import { BackButton, routes, usePagePassage } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { IconButton } from '@/shared/ui/Button';
import { DetailPage, DetailSection } from '@/shared/ui/DetailPage';
import { openMenu } from '@/shared/ui/overlays';
import { openBoardPicker } from './board-picker';
import { conceptMenu } from './concept-actions';
import { ConceptBoards } from './ConceptBoards';
import { ConceptDocument } from './ConceptDocument';
import { ConceptHeading } from './ConceptHeading';
import { MissingConcept } from './ConceptPanel';
import { ConceptProperties } from './ConceptProperties';
import { ConnectionList } from './ConnectionList';
import { RelatedQuestions } from './RelatedQuestions';

/** Full-page reading and editing, with everything related next to the document. */
export function ConceptPage() {
  const { conceptId = '' } = useParams();
  const concept = useConcept(conceptId);
  const navigate = useNavigate();
  const passage = usePagePassage();
  useDocumentTitle(concept?.title);

  if (!concept) return <MissingConcept />;
  return (
    <DetailPage
      title={concept.title}
      back={<BackButton fallback={routes.knowledge} />}
      actions={
        <IconButton
          icon={Ellipsis}
          label="Concept actions"
          onClick={(event) => {
            const anchor = event.currentTarget;
            openMenu(
              anchor,
              conceptMenu([concept], {
                anchor,
                navigate: (path) => void navigate(path),
                addToBoard: (ids) => openBoardPicker(anchor, ids),
              }),
            );
          }}
        />
      }
      aside={
        <>
          <ConceptProperties concept={concept} />
          <DetailSection title="Connections">
            <ConnectionList conceptId={concept.id} />
          </DetailSection>
          <DetailSection title="Questions">
            <RelatedQuestions concept={concept} />
          </DetailSection>
          <DetailSection title="Boards">
            <ConceptBoards conceptId={concept.id} />
          </DetailSection>
        </>
      }
    >
      <ConceptHeading key={concept.id} concept={concept} large />
      <div className="mt-4">
        <ConceptDocument key={concept.id} concept={concept} passage={passage} />
      </div>
    </DetailPage>
  );
}
