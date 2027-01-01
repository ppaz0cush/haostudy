import { isSame, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { freeLinks, guardPages, writePage, type PageState } from '../render/state';
import { isRefusedByGuard } from '../workspaces/workspaces';
import { notePages } from './notes';
import { undoingOf, type Note, type Outline, type Remainder } from './outline';
import { rememberProgress } from './progress';
import { hasSet, nameOtherJobs } from './reasons';

const FIELDS = ['title', 'link', 'sha256', 'archivedAt'] as const satisfies (keyof PageState)[];
type State = PageState | null;
const parse = (state: string | null): State =>
  state === null ? null : (JSON.parse(state) as PageState);

/**
 * Takes back what the job has done to pages of Render, where nobody has changed the same since. They belong to no workspace, so like settings they are a step of their own. What it has made
 * is deleted, unless the user has worked with it, and what it has deleted is there again, for him alone.
 */
export async function takeBackPages(
  db: D1Database,
  outline: Outline,
  open: readonly Note[],
  actor: string,
  isLast: boolean,
): Promise<{ changed: number; stays: Map<Note, Remainder> }> {
  const { publicSince, usedIds, linksOfOthers } = await readOthers(
    db,
    outline,
    new Set(open.map(({ id }) => id)),
  );
  const found = new Map(open.map(({ id, now }) => [id, now as string | null]));
  const states = new Map([...found].map(([id, now]) => [id, parse(now)]));
  const fields = new Map<Note, string[]>();
  // Of each page, the latest first.
  for (const note of open) {
    const taken = takeBackNote(note, states.get(note.id) ?? null, {
      publicSince: publicSince.get(note.id),
      // What came back with everything in it can go again: that stays stored, as when an AI deletes the page.
      isUsed: !outline.isBringingBack && usedIds.has(note.id),
    });
    states.set(note.id, taken.next);
    fields.set(note, taken.stays);
  }
  for (const id of findConflicts(states, found, linksOfOthers)) {
    const last = open.findLast((note) => note.id === id)!;
    fields.set(last, [...fields.get(last)!, 'link']);
  }

  const stays = new Map<Note, Remainder>();
  for (const [note, names] of fields) {
    if (names.length > 0) stays.set(note, { because: 'changed', fields: names });
  }
  await nameOtherJobs(
    db,
    outline,
    [...stays].map(([{ table, id, first }, stay]) => ({
      stay,
      table,
      id,
      isReason: hasSet(stay.fields!, { now: parse(found.get(id)!) ?? undefined, since: first }),
    })),
  );

  const changes = [...states].filter(([id, state]) => !isSame(state, parse(found.get(id)!)));
  const read = changes.map(([id]) => [id, found.get(id)!] as const);
  const marks = new Map(open.map((note) => [note, stays.get(note) ?? null]));
  try {
    await db.batch([
      guardPages(db, [...found]),
      // Two of them can get the links of each other.
      freeLinks(
        db,
        changes.map(([id]) => id),
      ),
      ...changes.map(([id, state]) => writePage(db, id, state)),
      ...(outline.isBringingBack ? [] : [notePages(db, undoingOf(outline.jobId), read)]),
      ...rememberProgress(db, outline, { marks, actor, hasChanged: changes.length > 0, isLast }),
    ]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    throw new ApiError('behind', 'A page was changed in the meantime');
  }
  return { changed: changes.length, stays };
}

/** Since when everybody can open it: from before the job, or before it was undone when this brings it back, or only after that. */
type PublicSince = 'before' | 'after';

/** Which pages everybody can open, which ones remember something that he has ticked or written there, and the links of those that the job has not touched. */
async function readOthers(
  db: D1Database,
  { workspace, jobId, isBringingBack }: Outline,
  ids: ReadonlySet<Id>,
) {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.link, iif(l.since > ${isBringingBack ? 'coalesce(j.undone_at, j.started_at)' : 'j.started_at'}, 'after', 'before') AS since,
         l.link IS NOT NULL AS isPublic,
         EXISTS (SELECT 1 FROM render_memory m WHERE m.page_id = p.id AND m.texts <> '{}') AS isUsed
       FROM render_pages p JOIN ai_jobs j ON j.workspace_id = ?1 AND j.id = ?2
         LEFT JOIN public_links l ON l.link = p.link AND l.kind = 'render' AND l.target_id = p.id`,
    )
    .bind(workspace.id, jobId)
    .all<{ id: Id; link: string; since: PublicSince; isPublic: 0 | 1; isUsed: 0 | 1 }>();
  return {
    publicSince: new Map(
      results.flatMap(({ id, since, isPublic }) => (isPublic ? [[id, since] as const] : [])),
    ),
    usedIds: new Set(results.flatMap(({ id, isUsed }) => (isUsed ? id : []))),
    linksOfOthers: results.flatMap(({ id, link }) => (ids.has(id) ? [] : link)),
  };
}

/** What becomes of a page, and which fields of it stay as they are. */
function takeBackNote(
  note: Note,
  now: State,
  { publicSince, isUsed }: { publicSince: PublicSince | undefined; isUsed: boolean },
): { next: State; stays: string[] } {
  const [before, after] = [parse(note.before), parse(note.after)];
  // What somebody else has deleted stays deleted, and what is there again is no work of this job.
  if (after === null) return { next: now ?? before, stays: [] };
  if (now === null) return { next: null, stays: [] };
  if (before === null) {
    const stays = [
      ...FIELDS.filter((field) => now[field] !== after[field]),
      ...(publicSince ? ['isPublic'] : []),
      ...(isUsed ? ['remembered'] : []),
    ];
    return { next: stays.length > 0 ? now : null, stays };
  }
  const changed = FIELDS.filter(
    (field) => before[field] !== after[field] && now[field] !== before[field],
  );
  // Others may know the link of a page that has become public since.
  const stays = changed.filter(
    (field) => now[field] !== after[field] || (field === 'link' && publicSince),
  );
  const back = changed.filter((field) => !stays.includes(field));
  // Nobody else has ever seen the HTML from before. He can make the page private, and then take the rest back.
  const isForHimAlone = publicSince === 'after' && back.includes('sha256');
  const next = {
    ...now,
    ...Object.fromEntries(back.map((field) => [field, before[field]])),
    ...(isForHimAlone && { sha256: now.sha256 }),
  };
  return { next, stays: isForHimAlone ? [...stays, 'isPublic'] : stays };
}

/** Another page can have the link by now. Then this one keeps the link that it has, or stays deleted. Changes `states`, and returns the pages that this is about. */
function findConflicts(
  states: Map<Id, State>,
  found: ReadonlyMap<Id, string | null>,
  linksOfOthers: readonly string[],
): Id[] {
  const conflicts: Id[] = [];
  for (;;) {
    const isKept = ([id, state]: [Id, State]) =>
      state !== null && state.link === parse(found.get(id)!)?.link;
    const taken = new Set(linksOfOthers);
    for (const entry of states) if (isKept(entry)) taken.add(entry[1]!.link);
    const wrong = [...states].find((entry) => {
      const [, state] = entry;
      if (!state || isKept(entry)) return false;
      const isTaken = taken.has(state.link);
      taken.add(state.link);
      return isTaken;
    });
    if (!wrong) return conflicts;
    const [id, state] = wrong;
    const now = parse(found.get(id)!);
    states.set(id, now && { ...state!, link: now.link });
    conflicts.push(id);
  }
}
