import { ArrowDown, ArrowUp, Ellipsis, Plus } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { selectTemplates, transact, useDocument, useEntities } from '@/data';
import { moveBy, reorder, type Id } from '@/domain';
import { routes } from '@/navigation';
import { CONCEPT_WORDS, HAS_QUESTIONS } from '@/shared/config/space';
import { Button, IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { SettingGroup } from '@/shared/ui/SettingRow';
import { JUST_ADDED } from './just-added';
import { templateActions, templateMenu } from './template-actions';

const KIND = HAS_QUESTIONS ? 'concept or answer' : CONCEPT_WORDS.one;

const move = (ids: readonly Id[], id: Id, by: number) =>
  transact({ label: 'Reorder templates' }, (tx) => reorder(tx, 'templates', moveBy(ids, id, by)));

/** All templates. Each has a page of its own, which was here before 2027. */
export function TemplateSettings() {
  const { itemId = '' } = useParams();
  const isTemplate = useEntities((state) => state.templates.has(itemId));
  return isTemplate ? <Navigate to={routes.template(itemId)} replace /> : <TemplateList />;
}

function TemplateList() {
  const navigate = useNavigate();
  const templates = useEntities(selectTemplates);
  const ids = templates.map(({ id }) => id);
  return (
    <SettingGroup
      title="Templates"
      description={`What a new text can start with. An empty ${KIND} offers them in this order, and “/” inserts one anywhere. Changing a template does not change the texts that were started with it.`}
    >
      <ul>
        {templates.map((template, index) => (
          <li key={template.id} className="flex min-h-9 items-center gap-2 border-b border-line">
            <Link
              to={routes.template(template.id)}
              className="flex min-w-0 flex-1 items-baseline gap-4 rounded-md px-1 py-1.5 hover:bg-hover"
            >
              <span className="w-44 shrink-0 truncate font-medium">{template.name}</span>
              <Contents documentId={template.documentId} />
            </Link>
            <IconButton
              icon={Ellipsis}
              size="sm"
              label={`Actions for ${template.name}`}
              onClick={(event) =>
                openMenu(event.currentTarget, [
                  {
                    label: 'Move up',
                    icon: ArrowUp,
                    disabled: index === 0,
                    onSelect: () => move(ids, template.id, -1),
                  },
                  {
                    label: 'Move down',
                    icon: ArrowDown,
                    disabled: index === templates.length - 1,
                    onSelect: () => move(ids, template.id, 1),
                  },
                  { type: 'separator' },
                  ...templateMenu(template),
                ])
              }
            />
          </li>
        ))}
      </ul>
      <Button
        icon={Plus}
        className="mt-3"
        onClick={(event) =>
          templateActions.add(
            event.currentTarget,
            (id) => void navigate(routes.template(id), { state: JUST_ADDED }),
          )
        }
      >
        Add template
      </Button>
    </SettingGroup>
  );
}

function Contents({ documentId }: { documentId: Id | null }) {
  const text = useDocument(documentId);
  if (text.status === 'loading') return null;
  const lines = text.status === 'ready' ? text.value.plainText.split('\n').filter(Boolean) : [];
  return (
    <span className="min-w-0 flex-1 truncate text-fg-faint">
      {lines.slice(0, 12).join(' · ') || 'Nothing in it yet'}
    </span>
  );
}
