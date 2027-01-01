import { useParams } from 'react-router';
import { useConcept } from '@/data';
import { onOneLine } from '@/domain';
import { ReadingPage } from '@/features/reading';
import { BackButton, goTo, routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { PageHeader } from '@/shared/ui/PageHeader';
import { ConceptHeading } from './ConceptHeading';
import { ConceptMenuButton } from './ConceptMenuButton';
import { ConceptSections } from './ConceptSections';
import { ConceptText, noteDocument, noteEdited } from './ConceptText';
import { NoConcept } from './NoConcept';
import { SharedButton } from './sharing';

/** `/concepts/<id>`, also with a passage (`#<block>`). A drawing of it on the full screen (`?drawing=<id>`) is shown by the shell. */
export function ConceptPage() {
  const { conceptId } = useParams();
  const concept = useConcept(conceptId);
  useDocumentTitle(concept && onOneLine(concept.title));
  const back = <BackButton fallback={routes.start} />;
  if (!concept) {
    return (
      <>
        <PageHeader title={back} />
        <NoConcept />
      </>
    );
  }
  const { id, documentId } = concept;
  return (
    <ReadingPage
      key={id}
      place={{ ownerId: id, documentId, onEdited: () => noteEdited(concept) }}
      onCreate={(created) => noteDocument(id, created)}
      renderHeader={(choices) => (
        <PageHeader
          title={back}
          actions={
            <>
              <SharedButton concept={concept} />
              {choices}
              <ConceptMenuButton concept={concept} isPage onDeleted={() => goTo(routes.start)} />
            </>
          }
        />
      )}
      renderHeading={(isAlone) =>
        isAlone ? (
          <h1 className="text-lg font-semibold whitespace-pre-line">{concept.title}</h1>
        ) : (
          <ConceptHeading concept={concept} isLarge />
        )
      }
      renderText={(reading) => <ConceptText concept={concept} {...reading} />}
      below={<ConceptSections concept={concept} />}
    />
  );
}
