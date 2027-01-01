import type { ActivityStay, ActivityThing, ActivityType, AiJob } from '@/contract';
import type { TakenBack, UndoDirection } from '@/data';
import { sayAll } from '@/features/history';
import type { Id } from '@/domain';
import { areTexts, forSentence, titleOf } from './fields';
import { sayCounts, totalOf } from './kinds';

/** "AI: Claude" is called Claude, and a program like its key. Without such a beginning, it is a browser of the user. */
export function writerOf(actor: string): { name: string; isAi: boolean; isUser: boolean } {
  const [, prefix, name] = /^(AI|key): (.*)$/s.exec(actor) ?? [];
  return { name: name ?? actor, isAi: prefix === 'AI', isUser: prefix === undefined };
}

/** The words of the AI, or whose job it was. */
export const nameOfJob = ({ title, actor }: Pick<AiJob, 'title' | 'actor'>): string =>
  title ? `“${shorten(title)}”` : `what ${writerOf(actor).name} did`;

const LETTERS = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** By letters, because half an emoji is none. */
const shorten = (text: string): string => {
  if (text.length <= 60) return text;
  const letters = Array.from(LETTERS.segment(text), ({ segment }) => segment);
  return letters.length > 60 ? `${letters.slice(0, 59).join('').trimEnd()}…` : text;
};

/** The same as somebody who has done something. */
export function nameOfDoer(job: Pick<AiJob, 'title' | 'actor'>): string {
  const { name } = writerOf(job.actor);
  return job.title ? `${nameOfJob(job)} by ${name}` : name;
}

/** What has stayed, for a sentence. */
function nameOfThing(thing: Pick<ActivityThing, 'type' | 'id' | 'title'>): string {
  const title = `“${shorten(titleOf(thing))}”`;
  if (thing.type === 'document') return `the page of ${title}`;
  if (thing.type === 'drawing') return `a drawing in ${title}`;
  if (thing.type === 'setting') return `the setting ${title}`;
  return title;
}

/** Why something stays, as "because …": who or what is in the way, and what it does. */
export function causeOf(type: ActivityType, stay: ActivityStay): { who: string; does: string } {
  const { because, fields, excerpts, neededBy, job } = stay;
  const isText = type === 'document' || type === 'drawing';
  const quoted = isText ? excerpts.map((excerpt) => `“${excerpt}”`) : [];
  const were = (things: readonly string[]) => (things.length > 1 ? 'were' : 'was');
  if (because === 'missing')
    return { who: 'the version from before', does: 'is not kept any more' };
  if (because === 'needed') {
    return { who: neededBy ? nameOfThing(neededBy) : 'something else', does: 'needs it' };
  }
  if (because === 'deleted') {
    if (job) return { who: nameOfDoer(job), does: 'has deleted it since' };
    return quoted.length > 0
      ? { who: sayAll(quoted), does: `${were(quoted)} deleted since` }
      : { who: 'it or what it belongs to', does: 'was deleted since' };
  }
  // Without a job it need not have been the user. The server only names one when that is certain.
  const details = forSentence(type, fields);
  if (areTexts(fields)) {
    const where = `in ${sayAll(details)} since`;
    return job
      ? { who: nameOfDoer(job), does: `has written ${where}` }
      : { who: 'something', does: `was written ${where}` };
  }
  const changed = isText ? quoted : details;
  const what = sayAll(changed) || 'it';
  return job
    ? { who: nameOfDoer(job), does: `has changed ${what} since` }
    : { who: what, does: `${were(changed)} changed since` };
}

/** So many names, and so many reasons, can be read before a message disappears. */
const NAMES = 3;
const REASONS = 2;

/** What has stayed and why, in short. Where the reason is the same, it is only said once. */
function sayStays({ stays, stayCount }: TakenBack, not = 'Not undone'): string {
  const groups = Map.groupBy(stays, ({ type, stays: stay }) => {
    // The details are in the list. That somebody has written in a text is what the user fears for.
    const fields = areTexts(stay.fields) ? stay.fields : [];
    const excerpts = stay.because === 'deleted' ? stay.excerpts : [];
    const { who, does } = causeOf(type, { ...stay, fields, excerpts });
    return `${who} ${does}`;
  });
  const shown = [...groups].slice(0, REASONS).map(([cause, things]) => {
    const names = things.slice(0, NAMES).map(nameOfThing);
    const more = things.length - names.length;
    return `${not}, because ${cause}: ${sayAll(more > 0 ? [...names, `${more} more`] : names)}.`;
  });
  const said = [...groups.values()].slice(0, REASONS).reduce((sum, { length }) => sum + length, 0);
  const rest = stayCount - said;
  return [...shown, ...(rest > 0 ? [`${not} for other reasons: ${rest} more.`] : [])].join(' ');
}

/** Says after undoing or bringing back what has happened. */
export function describeOutcome(
  before: AiJob,
  direction: UndoDirection,
  done: TakenBack,
): { title: string; description: string } {
  const name = nameOfJob(before);
  const isUndo = direction === 'undo';
  if (done.stayCount > 0) {
    const isRest = before.state === 'partly_undone';
    const result = done.changed > 0 ? 'Partly' : isRest ? 'Nothing more' : 'Nothing';
    return {
      title: `${result} ${isUndo ? 'undone' : 'brought back'}: ${name}`,
      description: sayStays(done, isUndo ? 'Not undone' : 'Not brought back'),
    };
  }
  if (done.changed === 0) {
    return {
      title: isUndo ? 'There was nothing left to undo' : 'There was nothing left to bring back',
      description: isUndo
        ? 'It was undone already, or what it was about is not there any more.'
        : 'It was brought back already, or what it was about is not there any more.',
    };
  }
  return {
    title: `${isUndo ? 'Undone' : 'Brought back'}: ${name}`,
    description: `${sayDone(before, direction)}${isUndo && before.deleted.concept ? PRIVATE_NOW : ''}`,
  };
}
/** Deleting has ended that, and nothing brings it back but he himself. */
const PRIVATE_NOW =
  ' Only you can read a concept that is back, also if it was shared before it was deleted.';

/**
 * Something that is back can be what was taken out before he has shared the page, and he is not looking at it now. Empty when nobody else can read anything of it. A job names only some of
 * what it has changed, the most important first.
 */
export function sayWhoReads(
  things: readonly ActivityThing[],
  isShared: (conceptId: Id) => boolean,
): string {
  const concepts = things.flatMap((thing) => (thing.type === 'concept' ? thing : (thing.of ?? [])));
  const shared = new Map(
    concepts.flatMap(({ type, id, title }) =>
      type === 'concept' && isShared(id) ? [[id, `“${shorten(title)}”`] as const] : [],
    ),
  );
  if (shared.size === 0) return '';
  return ` ${sayAll([...shared.values()])} ${shared.size === 1 ? 'is' : 'are'} shared: others see how ${shared.size === 1 ? 'it is' : 'they are'} now.`;
}

/** What has become of created, changed and deleted things, for one and for more. */
const RESULTS = {
  undo: [
    ['was removed', 'were removed'],
    ['is as before', 'are as before'],
    ['is back', 'are back'],
  ],
  'bring-back': [
    ['is back', 'are back'],
    ['is changed again', 'are changed again'],
    ['is deleted again', 'are deleted again'],
  ],
} as const;

const sayDone = ({ created, changed, deleted }: AiJob, direction: UndoDirection): string =>
  `${sayAll(
    [created, changed, deleted].flatMap((counts, index) => {
      const [one, more] = RESULTS[direction][index]!;
      const total = totalOf(counts);
      return total > 0 ? [`${sayCounts(counts)} ${total === 1 ? one : more}`] : [];
    }),
  )}.`;
