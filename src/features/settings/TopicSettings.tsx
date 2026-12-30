import { ArrowDown, ArrowUp, Ellipsis, Plus, Trash2 } from 'lucide-react';
import {
  selectConceptsByTopic,
  selectQuestionsByTopic,
  selectTopics,
  transact,
  useEntities,
  useWiki,
} from '@/data';
import { createTopic, moveBy, reorder, type Id } from '@/domain';
import { topicActions } from '@/features/topics';
import { HAS_QUESTIONS, IS_WIKI, TOPIC_WORDS } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import { colorEntries } from '@/shared/ui/color-menu';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { Dot } from '@/shared/ui/Tag';
import { SettingGroup } from '@/shared/ui/SettingRow';

const GROUPED = IS_WIKI
  ? 'articles'
  : `${HAS_QUESTIONS ? 'concepts, questions' : 'concepts'} and boards`;

const move = (ids: readonly Id[], id: Id, by: number) =>
  transact({ label: `Reorder ${TOPIC_WORDS.many}` }, (tx) =>
    reorder(tx, 'topics', moveBy(ids, id, by)),
  );

export function TopicSettings() {
  const topics = useEntities(selectTopics);
  const concepts = useEntities(selectConceptsByTopic);
  const articles = useWiki((state) => state.articles);
  const questions = useEntities(selectQuestionsByTopic);
  const ids = topics.map(({ id }) => id);

  return (
    <SettingGroup
      title={TOPIC_WORDS.title}
      description={`Subjects that group ${GROUPED}. Their order is the order in every list of ${TOPIC_WORDS.many}.`}
    >
      <ul>
        {topics.map((topic, index) => (
          <li key={topic.id} className="flex min-h-9 items-center gap-2 border-b border-line py-1">
            <button
              type="button"
              aria-label={`Color of ${topic.name}`}
              onClick={(event) =>
                openMenu(
                  event.currentTarget,
                  colorEntries(topic.color, (color) =>
                    topicActions.update(topic.id, { color }, `Change ${TOPIC_WORDS.one} color`),
                  ),
                )
              }
              className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-hover"
            >
              <Dot tone={topic.color} className="size-3" />
            </button>
            <div className="w-52 shrink-0 pr-1">
              <InlineEdit
                label="Topic name"
                value={topic.name}
                required
                onCommit={(name) =>
                  topicActions.update(topic.id, { name }, `Rename ${TOPIC_WORDS.one}`)
                }
                className="font-medium"
              />
            </div>
            <div className="min-w-0 flex-1 px-1">
              <InlineEdit
                label={`Description of ${topic.name}`}
                value={topic.description}
                placeholder="Description"
                onCommit={(description) =>
                  topicActions.update(
                    topic.id,
                    { description },
                    `Edit ${TOPIC_WORDS.one} description`,
                  )
                }
                className="text-fg-muted"
              />
            </div>
            <span className="shrink-0 text-xs text-fg-faint">
              {IS_WIKI
                ? plural(
                    [...articles.values()].filter(({ topicIds }) => topicIds.includes(topic.id))
                      .length,
                    'article',
                  )
                : plural(concepts.get(topic.id)?.length ?? 0, 'concept')}
              {HAS_QUESTIONS && `, ${plural(questions.get(topic.id)?.length ?? 0, 'question')}`}
            </span>
            <IconButton
              icon={Ellipsis}
              size="sm"
              label={`Actions for ${topic.name}`}
              onClick={(event) =>
                openMenu(event.currentTarget, [
                  {
                    label: 'Move up',
                    icon: ArrowUp,
                    disabled: index === 0,
                    onSelect: () => move(ids, topic.id, -1),
                  },
                  {
                    label: 'Move down',
                    icon: ArrowDown,
                    disabled: index === topics.length - 1,
                    onSelect: () => move(ids, topic.id, 1),
                  },
                  { type: 'separator' },
                  {
                    label: `Delete ${TOPIC_WORDS.one}`,
                    icon: Trash2,
                    danger: true,
                    onSelect: () => topicActions.remove(topic),
                  },
                ])
              }
            />
          </li>
        ))}
      </ul>
      <Button
        icon={Plus}
        className="mt-3"
        onClick={() =>
          transact({ label: `Add ${TOPIC_WORDS.one}` }, (tx) =>
            createTopic(tx, { name: `New ${TOPIC_WORDS.one}` }),
          )
        }
      >
        Add {TOPIC_WORDS.one}
      </Button>
    </SettingGroup>
  );
}
