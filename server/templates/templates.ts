import { createTemplate, deleteTemplate, updateTemplate, type Id } from '@/domain';
import { firstText } from '../documents/new-text';
import type { NewText } from '../documents/schema';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { read } from '../shared/read';
import { notFound, requireReferences } from '../shared/references';
import {
  all,
  CURRENT_WORKSPACE,
  isOneOf,
  select,
  withIds,
  type Selection,
} from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing, type WorkingCopy } from '../shared/working-copy';
import { toTemplate, type NewTemplate, type TemplateAnswer, type TemplateChange } from './schema';

const BLOCKS = `(SELECT d.blocks FROM documents d WHERE d.workspace_id = ${CURRENT_WORKSPACE} AND d.id = t.document_id)`;

export const listTemplates = (db: D1Database, page: PageRequest): Promise<Page<TemplateAnswer>> =>
  listPage(db, {
    ...page,
    table: 'templates',
    order: 't.sort_order, t.id',
    also: { blocks: BLOCKS },
    convert: (found) => toTemplate(found, found.also.blocks),
  });

export async function getTemplate(db: D1Database, id: Id): Promise<TemplateAnswer> {
  const {
    found: [found],
  } = await read(db, { found: { ...withIds('templates', [id]), also: { blocks: BLOCKS } } });
  if (!found) throw notFound('templates', id);
  return toTemplate(found, found.also.blocks);
}

function describe(copy: WorkingCopy, id: Id): TemplateAnswer {
  const found = copy.found('templates', id);
  const { documentId } = found.value;
  return toTemplate(found, documentId && copy.get('documents', documentId)?.blocks);
}

interface Draft extends Omit<NewTemplate, 'markdown'> {
  document?: NewText | undefined;
}

export const newTemplate = ({
  name,
  topicIds = [],
  order,
  document,
}: Draft): Step<TemplateAnswer> => {
  const text = firstText(document);
  return {
    load: [all('templates'), withIds('topics', topicIds), ...text.load],
    change: (copy) => {
      requireReferences(copy, 'topics', 'body.topicIds', topicIds);
      const { id } = createTemplate(copy, { name, topicIds });
      if (order !== undefined) updateTemplate(copy, id, { order });
      text.write(copy, 'templates', id);
      return describe(copy, id);
    },
  };
};

export const addTemplate = (
  editor: Editor,
  { markdown, ...draft }: NewTemplate,
): Promise<TemplateAnswer> =>
  edit(editor, newTemplate({ ...draft, document: markdown?.trim() ? { markdown } : undefined }));

const textOf = (id: Id): Selection =>
  select(
    'documents',
    isOneOf('t.id', {
      select: `SELECT document_id FROM templates WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?`,
      values: [id],
    }),
  );

export const templateChange = (
  id: Id,
  change: TemplateChange,
): RecordStep<'templates', TemplateAnswer> => ({
  table: 'templates',
  id,
  load: [textOf(id), withIds('topics', change.topicIds)],
  change: (copy, template) => {
    requireReferences(copy, 'topics', 'body.topicIds', change.topicIds);
    const patch = differing(template, change);
    if (patch) updateTemplate(copy, id, patch);
    return describe(copy, id);
  },
});

export const changeTemplate = (
  editor: Editor,
  id: Id,
  change: TemplateChange,
): Promise<TemplateAnswer> => editRecord(editor, templateChange(id, change));

/** Texts that were started with them stay. */
export const removalOfTemplates = (ids: readonly Id[]): Removal => ({
  load: [],
  change: (copy) => ids.forEach((id) => deleteTemplate(copy, id)),
});

export const removeTemplate = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'templates', id, removalOfTemplates([id]));
