import { readContent, readVersion, readVersions } from '@/data';
import type { DocBlock, Id } from '@/domain';
import { DocumentReader } from '@/features/documents';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { cn } from '@/shared/lib/cn';
import { Loading } from '@/shared/ui/feedback';
import { differenceOf, type Passage } from './text-difference';

/** Null when it is not kept any more. A text that did not exist has no blocks. */
async function readBlocks(id: Id, revision: number | null): Promise<readonly DocBlock[] | null> {
  if (revision === null) return [];
  const { current, earlier } = await readVersions('documents', id);
  if (current?.revision === revision) return (await readContent('documents', id))?.blocks ?? null;
  if (!earlier.some((version) => version.revision === revision)) return null;
  return (await readVersion('documents', id, revision)).blocks;
}

const LOOK = {
  removed: { sign: '−', label: 'Taken out', line: 'border-danger', text: 'text-danger' },
  added: { sign: '+', label: 'Added', line: 'border-accent', text: 'text-accent' },
} as const;

/** What an AI has taken out of a text and added to it, with everything else left out. */
export function TextChange({
  id,
  versions: { from, to },
}: {
  id: Id;
  versions: { from: number | null; to: number | null };
}) {
  const { value, problem } = useLoaded(`${id} ${from} ${to}`, () =>
    Promise.all([readBlocks(id, from), readBlocks(id, to)]),
  );
  if (problem) return <p className="mt-1.5 text-danger">This could not be loaded. {problem}</p>;
  if (!value) return <Loading className="justify-start px-0 py-2" />;
  const [before, after] = value;
  if (!before || !after) {
    return (
      <p className="mt-1.5 text-fg-muted">
        This version is not kept any more, because others came soon after it.
      </p>
    );
  }
  const passages = differenceOf(before, after);
  if (!passages.some(({ kind }) => kind !== 'same')) {
    return <p className="mt-1.5 text-fg-muted">Only the order is different.</p>;
  }
  return (
    <div className="mt-2 flex flex-col gap-2">
      {passages.map((passage, index) => (
        <PassageView key={index} passage={passage} />
      ))}
    </div>
  );
}

function PassageView({ passage: { kind, blocks } }: { passage: Passage }) {
  if (kind === 'same') {
    return (
      <p aria-label="The same as before" className="leading-none text-fg-faint">
        ⋯
      </p>
    );
  }
  const { sign, label, line, text } = LOOK[kind];
  return (
    <div role="group" aria-label={label} className={cn('flex gap-2.5 border-l-2 pl-2.5', line)}>
      <span aria-hidden className={cn('font-medium', text)}>
        {sign}
      </span>
      <DocumentReader blocks={blocks} showsEverything className="min-w-0 flex-1" />
    </div>
  );
}
