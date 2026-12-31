import { ArrowLeft, Ellipsis, LayoutTemplate, Tags } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { transact, useEntities } from '@/data';
import { updateTemplate, type Id, type Template } from '@/domain';
import { EditableDocument } from '@/features/documents';
import { openHistory } from '@/features/history';
import { ReadingPage } from '@/features/reading';
import { JUST_ADDED, templateActions, templateMenu } from '@/features/templates';
import { openTopicPicker, TopicTags } from '@/features/topics';
import { routes, usePeek } from '@/navigation';
import { TOPIC_WORDS } from '@/shared/config/space';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { live } from '@/shared/lib/live';
import { Button, IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { Property, ValueButton } from '@/shared/ui/Property';
import { openNewConcept } from './new-concept';

/** One template, read and written like the texts that begin with it. */
export function TemplatePage() {
  const { templateId = '' } = useParams();
  const template = useEntities((state) => state.templates.get(templateId));
  useDocumentTitle(template?.name);
  if (!template) {
    return (
      <EmptyState icon={LayoutTemplate} title="This template no longer exists" className="flex-1" />
    );
  }
  return <OpenTemplate key={template.id} template={template} />;
}

const noteText = (id: Id, documentId: Id): void =>
  transact({ label: 'Write template', undoable: false }, (tx) =>
    updateTemplate(tx, id, { documentId }),
  );

function OpenTemplate({ template }: { template: Template }) {
  const { id, name, documentId, topicIds } = template;
  const navigate = useNavigate();
  const { open } = usePeek();
  const isNew = useLocation().state === JUST_ADDED;
  const list = routes.settings('templates');
  return (
    <ReadingPage
      place={{ ownerId: id, documentId }}
      onCreate={(created) => noteText(id, created)}
      renderHeader={(choices) => (
        <PageHeader
          title={
            <span className="flex items-center gap-1.5">
              <Link
                to={list}
                className="-ml-1 flex items-center gap-1 rounded-md px-1 whitespace-nowrap text-fg-muted hover:text-fg"
              >
                <ArrowLeft size={14} aria-hidden />
                All templates
              </Link>
              <span className="flex shrink-0 items-center gap-1.5 rounded-md bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">
                <LayoutTemplate size={13} aria-hidden /> Template
              </span>
            </span>
          }
          actions={
            <>
              <Button
                onClick={() =>
                  openNewConcept({
                    template,
                    open: (conceptId) => open({ type: 'concept', id: conceptId }),
                  })
                }
              >
                Use template
              </Button>
              {choices}
              <IconButton
                icon={Ellipsis}
                label={`Actions for ${name}`}
                onClick={(event) =>
                  openMenu(
                    event.currentTarget,
                    templateMenu(template, () => void navigate(list)),
                  )
                }
              />
            </>
          }
        />
      )}
      renderHeading={() => (
        <InlineEdit
          label="Name of the template"
          value={name}
          required
          wrap
          onCommit={(value) => templateActions.rename(id, value)}
          className="text-2xl font-semibold"
        />
      )}
      properties={
        <Property icon={Tags} label={TOPIC_WORDS.title}>
          <ValueButton
            label={TOPIC_WORDS.title}
            onOpen={(anchor) =>
              openTopicPicker(
                anchor,
                live(useEntities, (state) => state.templates.get(id)?.topicIds ?? NONE),
                (next) => templateActions.setTopics(id, next),
              )
            }
          >
            {topicIds.length > 0 ? (
              <TopicTags ids={topicIds} />
            ) : (
              <span className="text-fg-faint">Add {TOPIC_WORDS.many}</span>
            )}
          </ValueButton>
        </Property>
      }
      renderText={(reading) => (
        <EditableDocument
          ownerId={id}
          documentId={documentId}
          onCreate={(created) => noteText(id, created)}
          onOpenHistory={() => openHistory({ collection: 'templates', id })}
          placeholder="Write the headings you want to start with, or press “/” for headings and lists"
          autoFocus={isNew}
          isLast
          {...reading}
        />
      )}
    />
  );
}

const NONE: readonly Id[] = [];
