import { ListPlus } from 'lucide-react';
import { setNewRecordDefaults, useNewRecordDefaults } from '@/data';
import type { SubpageScope } from '@/domain';
import { live } from '@/shared/lib/live';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openTopicPicker } from './TopicPicker';

/** In the menu of the column: the topics that new records get when nothing else gives them any. */
export const topicDefaultEntry = (scope: SubpageScope, anchor: PopupAnchor): MenuEntry => ({
  label: `Default for new ${scope}…`,
  icon: ListPlus,
  onSelect: () =>
    openTopicPicker(
      anchor,
      live(useNewRecordDefaults, (state) => state[scope].topicIds),
      (topicIds) => setNewRecordDefaults(scope, { topicIds }),
    ),
});
