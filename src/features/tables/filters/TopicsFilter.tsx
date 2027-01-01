import { LINK_MATCHES, type Id } from '@/domain';
import { TopicPicker } from '@/features/fields';
import { useLive } from '@/shared/lib/live';
import { changeFilter, liveFilter, type OpenTableView } from '../open-view';
import { operatorName } from './condition-fields';
import { OperatorChoice } from './OperatorChoice';

/** Chooses the topics that a table view asks for. It stays open for several. */
export function TopicsFilter({ view }: { view: OpenTableView }) {
  const match = useLive(liveFilter(view, 'topicMatch'));
  const chosen = useLive(liveFilter(view, 'topicIds'));
  return (
    <OperatorChoice
      label="What to ask of the topics"
      value={match}
      options={LINK_MATCHES.map((value) => ({
        value,
        label: operatorName({ holds: 'choices' }, value),
      }))}
      onChange={(topicMatch) => changeFilter(view, { topicMatch })}
    >
      {(match === 'any' || match === 'none') && (
        <TopicPicker
          value={chosen}
          onChange={(topicIds: readonly Id[]) => changeFilter(view, { topicIds })}
          canCreate={false}
        />
      )}
    </OperatorChoice>
  );
}
