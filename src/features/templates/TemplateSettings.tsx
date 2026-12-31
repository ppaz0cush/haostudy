import { ArrowDown, ArrowUp, Ellipsis, Plus } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { selectTemplates, transact, useDocument, useEntities } from '@/data';
import { moveBy, reorder, type Id } from '@/domain';
import { routes } from '@/navigation';
import { HAS_QUESTIONS, IS_WIKI } from '@/shared/config/space';
import { Button, IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { SettingGroup } from '@/shared/ui/SettingRow';
import { templateActions, templateMenu } from './template-actions';
import { JUST_ADDED, TemplateEditor } from './TemplateEditor';

const KIND = HAS_QUESTIONS ? 'concept or answer' : 'concept';

const move = (ids: readonly Id[], id: Id, by: number) =>
  transact({ label: 'Reorder templates' }, (tx) => reorder(tx, 'templates', moveBy(ids, id, by)));

/** All templates, or the one in the address. */
export function TemplateSettings() {
  const { itemId = '' } = useParams();
  const template = useEntities((state) => state.templates.get(itemId));
  return template ? <TemplateEditor key={template.id} template={template} /> : <TemplateList />;
}

function TemplateList() {
  const navigate = useNavigate();
  const templates = useEntities(selectTemplates);
  const ids = templates.map(({ id }) => id);
  return (
    <SettingGroup
      title={IS_WIKI ? 'Text templates' : 'Templates'}
      description={
        IS_WIKI
          ? 'Pieces of text that “/” inserts anywhere. Templates of whole articles are in the sidebar.'
          : `What a new text can start with. An empty ${KIND} offers them in this order, and “/” inserts one anywhere. Changing a template does not change the texts that were started with it.`
      }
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
