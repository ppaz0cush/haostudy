import {
  EMPTY_TABLE_FILTER,
  FIRST_COLUMNS,
  FIRST_LAYOUT,
  nameOfField,
  QUESTION_TYPE_ID,
  TEMPLATE_TYPE_ID,
  TYPE_FIELD_ID,
  WIKI_TYPE_ID,
  type Choice,
  type Field,
  type TableFilter,
  type TableRule,
  type TableView,
} from '@/domain';
import type { ExampleFolder } from './content';

type View = ExampleFolder['views'][number];

const view = (
  id: string,
  name: string,
  filter: Partial<TableFilter> = {},
  more: Partial<Omit<View, 'id' | 'name' | 'filter'>> = {},
): View => ({
  id: `tbv_${id}`,
  name,
  filter: { ...EMPTY_TABLE_FILTER, ...filter },
  columns: FIRST_COLUMNS,
  layout: FIRST_LAYOUT,
  practiceOrder: 'random',
  ...more,
});

const layout = (change: Partial<TableView['layout']>): Pick<View, 'layout'> => ({
  layout: { ...FIRST_LAYOUT, ...change },
});

const asking = (
  field: string,
  operator: TableRule['operator'],
  ...value: TableRule['value']
): Pick<TableFilter, 'advanced'> => ({
  advanced: { combinator: 'and', rules: [{ field, operator, value, muted: false }] },
});

export type ExampleFields = {
  fields: readonly Pick<Field, 'id' | 'name' | 'holds'>[];
  choices: readonly Pick<Choice, 'id' | 'fieldId' | 'name' | 'color'>[];
};

const KIND = 'fld_kind';
const MINUTES = 'fld_minutes';
export const TECH_FIELDS: ExampleFields = {
  fields: [
    { id: KIND, name: 'Kind', holds: 'choices' },
    { id: MINUTES, name: 'Minutes', holds: 'number' },
  ],
  choices: [
    { id: 'cho_theory', fieldId: KIND, name: 'theory', color: 'blue' },
    { id: 'cho_trade-off', fieldId: KIND, name: 'trade-off', color: 'purple' },
    { id: 'cho_realworld', fieldId: KIND, name: 'realworld', color: 'green' },
  ],
};

const PRACTICE_COLUMNS = [
  'title',
  'topics',
  'priority',
  'result',
  'practiced',
  'missed',
  nameOfField(KIND),
];
const WITH_RESULTS = ['title', 'type', 'topics', 'status', 'priority', 'result', 'missed'];
const QUESTIONS = { typeIds: [QUESTION_TYPE_ID] };
const KUBERNETES = { topicIds: ['top_kubernetes'] };
const DEPLOYMENT = { topicIds: ['top_deployment'] };

export const TECH_FOLDERS: readonly ExampleFolder[] = [
  {
    id: 'fol_everything',
    name: 'Everything',
    parentId: null,
    views: [
      view('everything', 'Everything', {}, { columns: [...FIRST_COLUMNS, nameOfField(KIND)] }),
      view('recent', 'Recently changed', {}, layout({ sorting: [{ id: 'updated', desc: true }] })),
      view(
        'by-status',
        'By status',
        {},
        {
          columns: ['title', 'type', 'topics', 'priority'],
          ...layout({ display: 'cards', groupBy: 'status' }),
        },
      ),
    ],
  },
  {
    id: 'fol_k8s',
    name: 'K8s',
    parentId: null,
    views: [
      view('k8s', 'All', KUBERNETES, { columns: WITH_RESULTS }),
      view(
        'k8s-questions',
        'Questions',
        { ...KUBERNETES, ...QUESTIONS },
        { columns: PRACTICE_COLUMNS },
      ),
      view(
        'k8s-weak',
        'Not good yet',
        { ...KUBERNETES, results: ['no', 'partly'] },
        { columns: PRACTICE_COLUMNS, practiceOrder: 'weak' },
      ),
    ],
  },
  {
    id: 'fol_deployment',
    name: 'Deployment',
    parentId: 'fol_k8s',
    views: [
      view('deployment', 'All', DEPLOYMENT, { columns: WITH_RESULTS }),
      view(
        'deployment-questions',
        'Questions',
        { ...DEPLOYMENT, ...QUESTIONS },
        { columns: PRACTICE_COLUMNS },
      ),
    ],
  },
  {
    id: 'fol_interview',
    name: 'Interview',
    parentId: null,
    views: [
      view('interview', 'All questions', QUESTIONS, { columns: PRACTICE_COLUMNS }),
      view(
        'interview-important',
        'Important',
        { ...QUESTIONS, priorities: ['high'] },
        { columns: PRACTICE_COLUMNS, practiceOrder: 'weak' },
      ),
      view(
        'interview-real',
        'Real world',
        { ...QUESTIONS, ...asking(nameOfField(KIND), 'any', 'cho_realworld') },
        { columns: [...PRACTICE_COLUMNS, nameOfField(MINUTES)] },
      ),
      view(
        'interview-short',
        'Under 5 minutes',
        { ...QUESTIONS, ...asking(nameOfField(MINUTES), 'less', 5) },
        { columns: [...PRACTICE_COLUMNS, nameOfField(MINUTES)] },
      ),
      view(
        'interview-designs',
        'System design',
        { typeIds: [WIKI_TYPE_ID], topicIds: ['top_system-design'] },
        { columns: [...PRACTICE_COLUMNS, nameOfField(MINUTES)] },
      ),
    ],
  },
  {
    id: 'fol_clean-up',
    name: 'Clean up',
    parentId: null,
    views: [
      view('unused', 'Used nowhere', asking('usedIn', 'equal', 0), {
        columns: ['title', 'type', 'topics', 'usedIn', 'updated'],
      }),
      view('almost-empty', 'Almost empty', { statuses: ['new'] }),
      view('without-topic', 'Without a topic', asking('topics', 'empty')),
      view(
        'templates',
        'Templates',
        { typeIds: [TEMPLATE_TYPE_ID] },
        { columns: ['title', 'topics', 'updated'] },
      ),
    ],
  },
];

const AMOUNT = 'fld_amount';
const PLAN = 'cho_plan';
export const LIFE_FIELDS: ExampleFields = {
  fields: [{ id: AMOUNT, name: 'Amount', holds: 'number' }],
  choices: [{ id: PLAN, fieldId: TYPE_FIELD_ID, name: 'plan', color: 'green' }],
};

const COSTS = ['title', 'topics', 'status', 'priority', nameOfField(AMOUNT)];

export const LIFE_FOLDERS: readonly ExampleFolder[] = [
  {
    id: 'fol_everything',
    name: 'Everything',
    parentId: null,
    views: [
      view('everything', 'Everything', {}, { columns: [...FIRST_COLUMNS, nameOfField(AMOUNT)] }),
    ],
  },
  {
    id: 'fol_plans',
    name: 'Plans',
    parentId: null,
    views: [
      view('plans', 'All plans', { typeIds: [PLAN] }, { columns: COSTS }),
      view('plans-costs', 'What costs money', asking(nameOfField(AMOUNT), 'filled'), {
        columns: COSTS,
        ...layout({ sorting: [{ id: nameOfField(AMOUNT), desc: true }] }),
      }),
    ],
  },
];
