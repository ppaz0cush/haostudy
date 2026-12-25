import { z } from '@hono/zod-openapi';
import type { Id } from '@/domain';

/** How an answer names a concept that something refers to: enough to decide whether to read it. */
export const conceptRefSchema = z.object({
  id: z.string(),
  title: z.string(),
  archivedAt: z.iso.datetime().nullable().meta({
    description: 'Not null: the user has put this concept away',
  }),
});
export type ConceptRef = z.output<typeof conceptRefSchema>;

/** As JSON, to be selected with `also`, because loading the complete concepts would take longer. */
export const selectConceptRef = (id: string): string =>
  `(SELECT ${conceptRefAsJson('c')} FROM concepts c WHERE c.workspace_id = t.workspace_id AND c.id = ${id})`;

export const conceptRefAsJson = (concept: string): string =>
  `json_object('id', ${concept}.id, 'title', ${concept}.title, 'archivedAt', ${concept}.archived_at)`;

export function parseConceptRef(id: Id, json: string | undefined): ConceptRef {
  const { title = '', archivedAt = null } = JSON.parse(json || '{}') as Partial<ConceptRef>;
  return { id, title, archivedAt };
}
