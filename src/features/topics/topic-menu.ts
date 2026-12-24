import { ExternalLink, Pencil, Trash2 } from 'lucide-react';
import type { Topic } from '@/domain';
import { routes } from '@/navigation';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { topicActions } from './topic-actions';
import { openTopicEditor } from './TopicEditor';

/** Context menu of a topic. The editor opens at the same place as the menu. */
export const topicMenu = (topic: Topic, anchor: PopupAnchor): MenuEntry[] => [
  {
    label: 'Open in new tab',
    icon: ExternalLink,
    onSelect: () => window.open(routes.topic(topic.id), '_blank'),
  },
  {
    label: 'Edit topic…',
    icon: Pencil,
    onSelect: () => openTopicEditor(anchor, topic.id),
  },
  { type: 'separator' },
  {
    label: 'Delete topic',
    icon: Trash2,
    danger: true,
    onSelect: () => topicActions.remove(topic),
  },
];
