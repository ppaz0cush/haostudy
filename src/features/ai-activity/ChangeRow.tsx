import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { ActivityChange, ActivityStay, ActivityType } from '@/contract';
import { openHistory, type HistoryOwner } from '@/features/history';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { fieldsInWords, titleOf, type FieldInWords } from './fields';
import { KINDS } from './kinds';
import { causeOf, nameOfDoer } from './outcome';
import { TextChange } from './TextChange';
import { ThingLink } from './ThingLink';

/** What came back from the trash is not new, but it was added as well. */
const DONE = { created: 'added', changed: 'changed', deleted: 'deleted' } as const;

/** What has happened to one thing. */
export function ChangeRow({ change }: { change: ActivityChange }) {
  const { type, did, versions, stays, isUndone, of } = change;
  const [isOpen, setOpen] = useState(false);
  const { icon: Icon, nouns } = KINDS[type];
  const isText = type === 'document' && versions !== null;
  const drawnIn = type === 'drawing' && did === 'changed' && of?.exists && ownerOf(of);
  return (
    <li aria-label={titleOf(change)} className="flex gap-2.5 py-1">
      <Icon size={14} aria-hidden className="mt-0.75 shrink-0 text-fg-faint" />
      <div className="min-w-0 flex-1">
        <p className="wrap-anywhere">
          <ThingLink thing={change} className={cn('font-medium', isUndone && 'text-fg-muted')} />{' '}
          <span className="text-fg-faint">
            · {type === 'node' && of ? `place on the board “${of.title}”` : nouns[0]} · {DONE[did]}
            {sinceThen(change)}
          </span>
          {isText && (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={isOpen}
              onClick={() => setOpen(!isOpen)}
              className="ml-1.5 h-5"
            >
              {isOpen ? 'Hide text' : 'Show text'}
            </Button>
          )}
          {drawnIn && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => openHistory(drawnIn)}
              className="ml-1.5 h-5"
            >
              Version history…
            </Button>
          )}
        </p>
        <Fields fields={fieldsInWords(change, change.fields)} />
        {isOpen && isText && <TextChange id={change.id} versions={versions} />}
        {stays && <Reason type={type} stays={stays} />}
      </div>
    </li>
  );
}

const OWNERS: Partial<Record<ActivityType, HistoryOwner['collection']>> = {
  concept: 'concepts',
  question: 'questions',
  attempt: 'attempts',
  template: 'templates',
  board: 'boards',
};
/** Whose version history has a drawing: pictures are compared by looking at them. */
function ownerOf({ type, id }: NonNullable<ActivityChange['of']>): HistoryOwner | undefined {
  const collection = OWNERS[type];
  return collection && { collection, id };
}

/** Whether it is still as the AI has left it. */
function sinceThen({ did, exists, isUndone, stays }: ActivityChange): string {
  if (isUndone) return ', undone';
  if (stays) return '';
  if (did === 'deleted') return exists ? ', there again since' : '';
  return exists ? '' : ', deleted since';
}

function Fields({ fields }: { fields: readonly FieldInWords[] }) {
  if (fields.length === 0) return null;
  return (
    <dl className="mt-0.5 text-fg-muted">
      {fields.map(({ label, isList, values }) => (
        <div key={label} className="wrap-anywhere">
          {label && <dt className="inline text-fg-faint">{label}</dt>}
          <dd className={cn('inline', label && 'ml-1.5')}>
            {!values ? (
              'changed'
            ) : isList ? (
              <>
                {values.to && <>added {values.to}</>}
                {values.to && values.from && ', '}
                {values.from && <>taken out {values.from}</>}
              </>
            ) : (
              <>
                <Value>{values.from}</Value> → <Value>{values.to}</Value>
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const Value = ({ children }: { children: string }): ReactNode =>
  children ? (
    <span className="text-fg">{children}</span>
  ) : (
    <span className="text-fg-faint">empty</span>
  );

/** With a link to what is in the way, because the user may want to take that back first. */
function Reason({ type, stays }: { type: ActivityType; stays: ActivityStay }) {
  const { who, does } = causeOf(type, stays);
  const { neededBy, job } = stays;
  const otherJob = job && (
    <Link to={routes.aiJob(job.id)} className="text-accent hover:underline">
      {nameOfDoer(job)}
    </Link>
  );
  return (
    <p className="mt-0.5 wrap-anywhere text-fg">
      Not undone, because{' '}
      {neededBy ? <ThingLink thing={neededBy} className="text-accent" /> : (otherJob ?? who)} {does}
      {neededBy && otherJob && <> since {otherJob}</>}.
    </p>
  );
}
