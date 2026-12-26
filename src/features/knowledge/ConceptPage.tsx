import { Ellipsis } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { useConcept } from '@/data';
import { MentionedIn, OutlinePlace, OutlineProvider } from '@/features/documents';
import { BackButton, routes, usePagePassage } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { IconButton } from '@/shared/ui/Button';
import { DetailPage, DetailSection } from '@/shared/ui/DetailPage';
import { openMenu } from '@/shared/ui/overlays';
import { openBoardPicker } from './board-picker';
import { conceptMenu } from './concept-actions';
import { CONCEPT_SECTIONS } from './concept-sections';
import { ConceptDocument } from './ConceptDocument';
import { ConceptHeading } from './ConceptHeading';
import { MissingConcept } from './ConceptPanel';
import { ConceptProperties } from './ConceptProperties';

/** Full-page reading and editing, with everything related next to the document. */
export function ConceptPage() {
  const { conceptId = '' } = useParams();
  const concept = useConcept(conceptId);
  const navigate = useNavigate();
  const passage = usePagePassage();
  useDocumentTitle(concept?.title);

  if (!concept) return <MissingConcept />;
  return (
    <OutlineProvider>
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
            <OutlinePlace />
            {CONCEPT_SECTIONS.map(({ tab, title, Content }) => (
              <DetailSection key={tab} title={title}>
                <Content concept={concept} />
              </DetailSection>
            ))}
            <MentionedIn id={concept.id} />
          </>
        }
      >
        <ConceptHeading key={concept.id} concept={concept} large />
        <div className="mt-4">
          <ConceptDocument key={concept.id} concept={concept} passage={passage} />
        </div>
      </DetailPage>
    </OutlineProvider>
  );
}
