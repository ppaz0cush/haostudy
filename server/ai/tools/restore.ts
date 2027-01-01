import { z } from '@hono/zod-openapi';
import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { ONLY_HE_RATES } from '../../concepts/schema';
import { restoreFromTrash } from '../../history/restoring/entry';
import { restoreOwnerless } from '../../history/restoring/ownerless';
import type { RestoredVersion } from '../../history/restoring/schema';
import { restoreValues } from '../../history/restoring/values';
import { restoreText } from '../../history/restoring/version';
import { ApiError } from '../../http/errors';
import { countTypes } from '../../shared/deletion';
import type { Editor } from '../../shared/edit';
import { PATHS, urlOf } from '../addresses';
import { readAddress } from '../pages';
import { fitting } from '../size';
import { tableOf } from '../things';
import { defineChange } from '../tool';
import { ONLY_THE_USER_DRAWS } from './gone';

const ROOM_FOR_LIST = 10_000;
/** Only the user changes them. */
const HIS: readonly (TableName | null)[] = ['relationships', 'relationshipTypes'];

export const restoreTool = defineChange({
  name: 'restore',
  title: 'Restore',
  description: `Brings back what was deleted, or how something was before. There are four ways:
- \`entry\`: something from the trash. list_trash has the entries; one is everything that was deleted together, and all of it comes back that is still deleted: a concept with its page, its drawings and its lines. \`stays\` says what could not, and why. If it needs something else that is deleted, restore that first, and then the same entry again.
- \`id\`, \`revision\` and \`version\`: an earlier version of the text of a page. Its drawings stay as they are now: only the user puts an earlier version of a drawing back, in the app. The revision is one of \`versions\` in get_history; read that version there before, to be sure that it is the right one. The present text becomes a version itself, so nothing is lost.
- \`id\`, \`revision\`, \`version\` and \`fields\`: some fields of anything get back what they were \`before\` a change. The revision is one of \`changes\` in get_history, and \`fields\` are names from there. All other fields stay as they are now.
- \`id\` alone: a text or drawing that nothing leads to (list_trash with \`withoutOwner\`). It goes back to what it was written for, or gets a new concept.

Only bring back what the user wants back. To take back what you have just done yourself, use undo_ai_job instead. What he has undone himself stays undone, unless he asks for it. Results of practice come back with their concept; those of one that exists only he can bring back, in the app.`,
  effect: 'changes',
  input: z.strictObject({
    entry: z.string().optional().meta({ description: 'From list_trash' }),
    id: z.string().trim().min(1).max(2_000).optional().meta({
      description: 'Of what gets its earlier text or fields back, or its address in the app',
    }),
    revision: z.int().min(0).optional().meta({ description: 'From get_history' }),
    version: z.string().optional().meta({
      description:
        'Together with the revision: the present `version` from get_history, of the text (`versions.current`), or of the thing itself for `fields`. If the user has changed it since, nothing is restored',
    }),
    fields: z.array(z.string()).min(1).max(50).optional().meta({
      description: 'For example ["title", "topicIds"]. Without it, the revision is one of the text',
    }),
    overruled: z.boolean().optional().meta({
      description:
        'Only if two changes have this revision: true for the one whose `kind` is "overruled"',
    }),
  }),
  covers: [
    'POST /trash/{id}/restore',
    'POST /documents/{id}/restore',
    'POST /history/{id}/restore',
    'POST /ownerless/{id}/restore',
  ],
  async run({ editor, origin, space }, { entry, id: given, revision, version, fields, overruled }) {
    if (entry !== undefined) {
      if ([given, revision, version, fields].some((it) => it !== undefined)) {
        throw new ApiError('bad_request', 'entry: comes back as a whole, so send nothing else');
      }
      return restoreEntry(editor, entry);
    }
    if (given === undefined) {
      throw new ApiError('bad_request', 'Say what to restore: `entry` from list_trash, or an `id`');
    }
    const id = readAddress(given, origin)?.id ?? given;
    if (revision !== undefined && version === undefined) {
      throw new ApiError(
        'version_required',
        'version: is needed, so that nothing disappears that the user has written since you have read it. get_history says it: look there at how it is now, and whether he still wants the earlier one',
      );
    }
    if (fields) {
      if (revision === undefined) {
        throw new ApiError('bad_request', 'revision: is needed, get_history has it');
      }
      if (fields.includes('status')) throw new ApiError('refused', ONLY_HE_RATES);
      if (HIS.includes(await tableOf(editor.db, id))) {
        throw new ApiError('refused', ONLY_THE_USER_DRAWS);
      }
      const earlier = { revision, fields, overruled };
      return restoreValues(editor, id, earlier, version);
    }
    const table = await tableOf(editor.db, id);
    if (revision !== undefined) {
      if (table === 'drawings') throw new ApiError('refused', ONLY_THE_USER_DRAWS);
      const restored = await restoreText(editor, id, revision, version);
      return describeVersion(restored, { origin, space });
    }
    if (table !== 'documents' && table !== 'drawings') {
      throw new ApiError(
        'bad_request',
        'revision: is needed, get_history has it. If this was deleted, send the `entry` that it is in instead, see list_trash',
      );
    }
    const { type, id: owner, title } = await restoreOwnerless(editor, id);
    return { type, id: owner, title, url: urlOfOwner(type, owner, { origin, space }) };
  },
});

/** Counts say enough about what is back, but everything that is not has to be named. */
async function restoreEntry(editor: Editor, entry: Id): Promise<object> {
  const { restored, changed, stays, unlinked } = await restoreFromTrash(editor, entry);
  return {
    restored: countTypes(restored),
    changed: countTypes(changed),
    stays: fitting(stays, ROOM_FOR_LIST),
    unlinked: fitting(unlinked, ROOM_FOR_LIST),
  };
}

type Place = Parameters<typeof urlOf>[0];

const describeVersion = ({ owner, ...content }: RestoredVersion, place: Place): object => ({
  ...content,
  ...(owner && { title: owner.title, url: urlOfOwner(owner.type, owner.id, place) }),
  note: 'What was there before is a version in its history now',
});

const urlOfOwner = (type: string, id: Id, place: Place): string | undefined =>
  type === 'concept' ? urlOf(place, PATHS.concept(id)) : undefined;
