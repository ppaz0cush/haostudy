import { Ellipsis } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { useConcept } from '@/data';
import { MentionedIn, OutlinePlace, OutlineProvider } from '@/features/documents';
import { ReadingPage } from '@/features/reading';
import { BackButton, routes } from '@/navigation';
import { CONCEPT_WORDS, IS_WIKI } from '@/shared/config/space';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { IconButton } from '@/shared/ui/Button';
import { DetailSection } from '@/shared/ui/DetailPage';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { openBoardPicker } from './board-picker';
import { conceptMenu } from './concept-actions';
import { CONCEPT_SECTIONS } from './concept-sections';
import { ConceptDocument, noteDocument, noteEdited } from './ConceptDocument';
import { ConceptHeading } from './ConceptHeading';
import { MissingConcept } from './ConceptPanel';
import { ConceptProperties } from './ConceptProperties';
import { WikiHeading, WikiPlace } from './WikiHeading';

/** Full-page reading and editing, with everything related next to the document. */
export function ConceptPage() {
  const { conceptId = '' } = useParams();
  const concept = useConcept(conceptId);
  const navigate = useNavigate();
  useDocumentTitle(concept?.title);

  if (!concept) return <MissingConcept />;
  const { id, title, documentId } = concept;
  const menuButton = (
    <IconButton
      icon={Ellipsis}
      label={`${CONCEPT_WORDS.title} actions`}
      onClick={(event) => {
        const anchor = event.currentTarget;
        openMenu(
          anchor,
          conceptMenu([concept], {
            anchor,
            navigate: (path) => void navigate(path),
            addToBoard: (ids) => openBoardPicker(anchor, ids),
            onDeleted: IS_WIKI ? () => void navigate(routes.knowledge) : undefined,
          }),
        );
      }}
    />
  );
  return (
    <OutlineProvider>
      <ReadingPage
        key={id}
        place={{ ownerId: id, documentId, onEdited: () => noteEdited(concept) }}
        onCreate={(created) => noteDocument(id, created)}
        renderHeader={(choices) => (
          <PageHeader
            title={
              IS_WIKI ? <WikiPlace concept={concept} /> : <BackButton fallback={routes.knowledge} />
            }
            meta={IS_WIKI ? undefined : title}
            actions={
              <>
                {choices}
                {menuButton}
              </>
            }
          />
        )}
        renderHeading={(isAlone) =>
          IS_WIKI ? (
            <WikiHeading concept={concept} isAlone={isAlone} />
          ) : (
            <ConceptHeading concept={concept} large />
          )
        }
        {...(!IS_WIKI && { properties: <ConceptProperties concept={concept} /> })}
        related={
          <>
            {!IS_WIKI && <OutlinePlace />}
            {CONCEPT_SECTIONS.map(({ tab, title: name, Content }) => (
              <DetailSection key={tab} title={name}>
                <Content concept={concept} />
              </DetailSection>
            ))}
            <MentionedIn id={id} />
          </>
        }
        renderText={(reading) => <ConceptDocument concept={concept} {...reading} />}
      />
    </OutlineProvider>
  );
}
