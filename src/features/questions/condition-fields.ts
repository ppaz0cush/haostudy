import type { QuestionField } from '@/domain';
import {
  PRIORITY_CONDITION,
  STATUS_CONDITION,
  useKnowledgeCondition,
  useTopicCondition,
  wordsCondition,
} from '@/features/knowledge';
import type { ConditionFieldChoice } from '@/features/table-views';
import { RATING_CHOICES } from './labels';

const DAYS = [3, 7, 14, 30, 90].map((days) => ({ value: days, label: `${days} days` }));

export const useQuestionConditions = (): ConditionFieldChoice<QuestionField>[] => [
  useTopicCondition(),
  useKnowledgeCondition(),
  STATUS_CONDITION,
  PRIORITY_CONDITION,
  {
    field: 'confidence',
    label: 'Confidence',
    operators: PRIORITY_CONDITION.operators,
    input: { kind: 'several', choices: RATING_CHOICES },
  },
  {
    field: 'reviewed',
    label: 'Reviewed',
    operators: [
      { value: 'none', label: 'not in the last' },
      { value: 'any', label: 'in the last' },
      { value: 'empty', label: 'never' },
      { value: 'filled', label: 'at least once' },
    ],
    input: { kind: 'one', choices: DAYS },
  },
  {
    field: 'answer',
    label: 'Answer',
    operators: [
      { value: 'filled', label: 'is written' },
      { value: 'empty', label: 'is missing' },
    ],
  },
  wordsCondition('In question or note'),
];
