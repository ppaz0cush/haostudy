import { blocksToMarkdown, type DocBlock } from '@/domain';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { CURRENT_WORKSPACE, type Found } from '../shared/selection';
import type { TemplateAnswer } from './schema';

const BLOCKS = `(SELECT d.blocks FROM documents d WHERE d.workspace_id = ${CURRENT_WORKSPACE} AND d.id = t.document_id)`;

export const listTemplates = (db: D1Database, page: PageRequest): Promise<Page<TemplateAnswer>> =>
  listPage(db, {
    ...page,
    table: 'templates',
    order: 't.sort_order, t.id',
    also: { blocks: BLOCKS },
    convert: toTemplate,
  });

function toTemplate({ version, value, also }: Found<'templates'>): TemplateAnswer {
  const { id, name, createdAt, updatedAt } = value;
  // Nothing was written in some yet.
  const markdown = also.blocks ? blocksToMarkdown(JSON.parse(also.blocks) as DocBlock[]) : '';
  return { id, version, name, markdown, createdAt, updatedAt };
}
