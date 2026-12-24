import { ArrowLeft, Ellipsis } from 'lucide-react';
import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useConcept } from '@/data';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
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
  useDocumentTitle(concept?.title);

  if (!concept) return <MissingConcept />;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={
          <IconButton
            icon={ArrowLeft}
            label="Back"
            onClick={() =>
              // A page opened in a new tab has nothing to go back to.
              window.history.length > 1 ? navigate(-1) : navigate(routes.knowledge)
            }
          />
        }
        meta={concept.title}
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
                  open: () => {},
                  navigate: (path) => void navigate(path),
                  addToBoard: (ids) => openBoardPicker(anchor, ids),
                }).slice(1),
              );
            }}
          />
        }
      />
      <div className="flex min-h-0 flex-1 gap-8 overflow-y-auto px-14 pb-24">
        <article className="mx-auto w-full max-w-(--doc-width) min-w-0 pt-3">
          <ConceptHeading concept={concept} large />
          <div className="mt-4">
            <ConceptDocument key={concept.id} concept={concept} />
          </div>
        </article>
        <aside className="w-80 shrink-0 pt-4">
          <ConceptProperties concept={concept} />
          <Section title="Connections">
            <ConnectionList conceptId={concept.id} />
          </Section>
          <Section title="Questions">
            <RelatedQuestions concept={concept} />
          </Section>
          <Section title="Boards">
            <ConceptBoards conceptId={concept.id} />
          </Section>
        </aside>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4 border-t border-line pt-3">
      <h3 className="mb-2 font-semibold">{title}</h3>
      {children}
    </section>
  );
}
