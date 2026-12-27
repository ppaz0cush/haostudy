import { useEntities } from '@/data';
import type { ConceptField } from '@/domain';
import type { ConditionFieldChoice } from '@/features/table-views';
import { TopicPicker } from '@/features/topics';
import { ConceptPicker } from './ConceptPicker';
import { PRIORITY_CHOICES, STATUS_CHOICES } from './labels';

const LINKS: ConditionFieldChoice['operators'] = [
  { value: 'any', label: 'contains' },
  { value: 'none', label: 'does not contain' },
  { value: 'empty', label: 'is empty' },
  { value: 'filled', label: 'is not empty' },
];
const FIXED: ConditionFieldChoice['operators'] = [
  { value: 'any', label: 'is' },
  { value: 'none', label: 'is not' },
];

export const STATUS_CONDITION = {
  field: 'status',
  label: 'Status',
  operators: FIXED,
  input: { kind: 'several', choices: STATUS_CHOICES },
} as const satisfies ConditionFieldChoice;

export const PRIORITY_CONDITION = {
  field: 'priority',
  label: 'Priority',
  operators: FIXED,
  input: { kind: 'several', choices: PRIORITY_CHOICES },
} as const satisfies ConditionFieldChoice;

/** `place` says where the words are looked for, as the text filter does. */
export const wordsCondition = (place: string) =>
  ({
    field: 'words',
    label: 'Words',
    operators: LINKS.slice(0, 2),
    input: { kind: 'text', placeholder: place },
  }) as const satisfies ConditionFieldChoice;

export function useTopicCondition(): ConditionFieldChoice<'topics'> {
  const topics = useEntities((state) => state.topics);
  return {
    field: 'topics',
    label: 'Topic',
    operators: LINKS,
    input: {
      kind: 'links',
      nameOf: (id) => topics.get(id)?.name ?? 'Deleted topic',
      renderPicker: (value, onChange) => (
        <TopicPicker value={value} onChange={onChange} canCreate={false} />
      ),
    },
  };
}

export function useKnowledgeCondition(): ConditionFieldChoice<'concepts'> {
  const concepts = useEntities((state) => state.concepts);
  return {
    field: 'concepts',
    label: 'Knowledge',
    operators: LINKS,
    input: {
      kind: 'links',
      nameOf: (id) => concepts.get(id)?.title ?? 'Deleted concept',
      renderPicker: (value, onChange) => (
        <ConceptPicker value={value} onChange={onChange} canCreate={false} />
      ),
    },
  };
}

export const useConceptConditions = (): ConditionFieldChoice<ConceptField>[] => [
  useTopicCondition(),
  STATUS_CONDITION,
  PRIORITY_CONDITION,
  {
    field: 'document',
    label: 'Document',
    operators: [
      { value: 'filled', label: 'is written' },
      { value: 'empty', label: 'is missing' },
    ],
  },
  {
    field: 'connections',
    label: 'Connections',
    operators: [
      { value: 'filled', label: 'has some' },
      { value: 'empty', label: 'has none' },
    ],
  },
  wordsCondition('In title or description'),
];
