import { Spline } from 'lucide-react';
import { useMemo } from 'react';
import { selectRelationshipTypes, useEntities } from '@/data';
import { ownLabels, type Id, type OwnLabel } from '@/domain';
import { ChoiceList, FilterButton } from '@/shared/ui/FilterButton';
import { openPopover } from '@/shared/ui/overlays';
import { useExplorationUrl } from './use-exploration-url';

interface KindFilterProps {
  centerId: Id;
  /** What can be chosen here, whatever is chosen already. */
  findLabels: () => OwnLabel[];
}

/** Kinds of connection, and the labels that the user has written on single ones. */
export function KindFilter({ centerId, findLabels }: KindFilterProps) {
  const { typeIds, labels, showAllKinds } = useExplorationUrl(centerId);
  const types = useEntities(selectRelationshipTypes);
  const relationships = useEntities((state) => state.relationships);
  const chosen = useMemo(() => {
    if (labels.length === 0) return [];
    const all = ownLabels(relationships.values());
    // One that is not in use any more still narrows the view, so it has to be named.
    return labels.map((key) => all.find((label) => label.key === key) ?? { key, text: key });
  }, [labels, relationships]);
  return (
    <FilterButton
      icon={Spline}
      label="Kind"
      summary={[
        ...typeIds.flatMap((id) => types.find((type) => type.id === id)?.name ?? []),
        ...chosen.map(({ text }) => text),
      ].join(', ')}
      onOpen={(anchor) => {
        const found = findLabels();
        const others = chosen.filter(({ key }) => !found.some((label) => label.key === key));
        openPopover(anchor, () => <KindList centerId={centerId} own={[...found, ...others]} />);
      }}
      onClear={showAllKinds}
    />
  );
}

function KindList({ centerId, own }: { centerId: Id; own: readonly OwnLabel[] }) {
  const { typeIds, setTypeIds, labels, setLabels } = useExplorationUrl(centerId);
  const types = useEntities(selectRelationshipTypes);
  return (
    <div className="max-h-[min(var(--available-height),32rem)] max-w-72 overflow-y-auto">
      <ChoiceList
        options={types.map((type) => ({ value: type.id, label: type.name, tone: type.color }))}
        value={typeIds}
        onChange={setTypeIds}
      />
      {own.length > 0 && (
        <section aria-labelledby="own-labels" className="border-t border-line">
          <h3 id="own-labels" className="px-3 pt-2 text-xs font-medium text-fg-faint">
            Your labels
          </h3>
          <ChoiceList
            options={own.map(({ key, text }) => ({ value: key, label: text }))}
            value={labels}
            onChange={setLabels}
          />
        </section>
      )}
    </div>
  );
}
