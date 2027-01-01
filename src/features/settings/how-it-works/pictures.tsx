import type { ReactNode } from 'react';
import type { ColorName } from '@/domain';
import { CornerSigns } from '@/features/drawings';
import { cn } from '@/shared/lib/cn';
import { Checkbox } from '@/shared/ui/controls';
import { Tag } from '@/shared/ui/Tag';
import { Picture } from './parts';

interface NodeProps {
  children: string;
  isConcept?: boolean;
  hasNote?: boolean;
}

/** As it looks in a drawing, with the same signs. */
export const Node = ({ children, isConcept = false, hasNote = false }: NodeProps) => (
  <span className="relative inline-block rounded-md border border-line-strong bg-raised px-3 py-1 font-medium">
    {children}
    <CornerSigns
      name={children}
      note={hasNote ? 'A note' : undefined}
      conceptId={isConcept ? 'example' : null}
    />
  </span>
);

/** As on a page: the look belongs to `features/notes`. */
export const NotedWords = ({ children }: { children: string }) => (
  <span data-style-type="note">{children}</span>
);

export interface TopicTree {
  [name: string]: TopicTree;
}

interface TopicPictureProps {
  topics: TopicTree;
  concept: string;
  /** Names of its topics. */
  given: readonly string[];
}

const TONES: readonly ColorName[] = ['orange', 'teal', 'purple'];

const contains = (tree: TopicTree, name: string): boolean =>
  Object.entries(tree).some(([other, below]) => other === name || contains(below, name));

const Branches = ({ tree, tone }: { tree: TopicTree; tone: ColorName }) => (
  <ul className="ml-2.5 border-l border-line-strong pl-3">
    {Object.entries(tree).map(([name, below]) => (
      <li key={name} className="pt-1">
        <Tag tone={tone}>{name}</Tag>
        <Branches tree={below} tone={tone} />
      </li>
    ))}
  </ul>
);

export function TopicPicture({ topics, concept, given }: TopicPictureProps) {
  const roots = Object.entries(topics);
  const toneOf = (name: string): ColorName =>
    TONES[roots.findIndex(([root, below]) => root === name || contains(below, name))] ?? 'gray';
  return (
    <Picture
      label={`${roots.map(([name, below]) => `${name} has below it: ${Object.keys(below).join(', ')}`).join('. ')}. “${concept}” has the topics ${given.join(' and ')}.`}
    >
      <div className="flex gap-14">
        {roots.map(([name, below]) => (
          <div key={name}>
            <Tag tone={toneOf(name)}>{name}</Tag>
            <Branches tree={below} tone={toneOf(name)} />
          </div>
        ))}
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
        <span className="mr-1 font-medium">{concept}</span>
        {given.map((name) => (
          <Tag key={name} tone={toneOf(name)}>
            {name}
          </Tag>
        ))}
      </p>
    </Picture>
  );
}

const Arrow = ({ words, isDashed = false }: { words?: string; isDashed?: boolean }) => (
  <span className="relative block h-9">
    {words && (
      <span className="absolute inset-x-0 top-0 text-center text-xs text-fg-muted">{words}</span>
    )}
    <svg aria-hidden className="absolute inset-0 size-full">
      <defs>
        <marker
          id={isDashed ? 'how-dashed' : 'how-solid'}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
        >
          <path d="M0 0 10 5 0 10z" className={isDashed ? 'fill-fg-faint' : 'fill-fg'} />
        </marker>
      </defs>
      <line
        x1="4%"
        y1="55%"
        x2="96%"
        y2="55%"
        strokeWidth={1.5}
        strokeDasharray={isDashed ? '5 4' : undefined}
        markerEnd={`url(#${isDashed ? 'how-dashed' : 'how-solid'})`}
        className={isDashed ? 'stroke-fg-faint' : 'stroke-fg'}
      />
    </svg>
  </span>
);

interface LinesPictureProps {
  solid: { from: string; words: string; to: string; means: string };
  dashed: { from: string; to: string; means: string };
}

/** `from` of the dashed one is only text, and everything else a concept. */
export const LinesPicture = ({ solid, dashed }: LinesPictureProps) => (
  <Picture
    label={`${solid.means}, from ${solid.from} to ${solid.to}. ${dashed.means}, from ${dashed.from} to ${dashed.to}.`}
  >
    <div className="grid grid-cols-[auto_minmax(4rem,8rem)_auto_1fr] items-center gap-x-3.5 gap-y-2.5">
      <Node isConcept>{solid.from}</Node>
      <Arrow words={solid.words} />
      <Node isConcept>{solid.to}</Node>
      <span className="pl-3 text-fg-muted">{solid.means}</span>
      <Node>{dashed.from}</Node>
      <Arrow isDashed />
      <Node isConcept>{dashed.to}</Node>
      <span className="pl-3 text-fg-muted">{dashed.means}</span>
    </div>
  </Picture>
);

interface DeletingPictureProps {
  title: string;
  concepts: readonly { name: string; says: string; goes: boolean; because?: string }[];
}

/** What the app asks (`concepts/deleting/DeletionHost.tsx`), only to be looked at. */
export const DeletingPicture = ({ title, concepts }: DeletingPictureProps) => {
  const row = (name: string, goes: boolean, because: ReactNode, says: string) => (
    <li key={name} className="flex items-start gap-2 py-1">
      <Checkbox label={name} checked={goes} onCheckedChange={() => {}} className="mt-0.75" />
      <span className={cn('flex-1', !goes && 'text-fg-muted')}>
        {name}
        {because && <span className="block text-xs">{because}</span>}
      </span>
      <span className="text-fg-muted">{says}</span>
    </li>
  );
  return (
    <Picture
      label={`${title}. ${concepts.map(({ name, goes, because }) => `${name} ${goes ? 'goes along' : `stays, because it is ${because}`}`).join('. ')}.`}
    >
      <div inert className="max-w-90">
        <p className="mb-1 font-semibold">{title}</p>
        <ul>
          {concepts.map(({ name, goes, because, says }) => row(name, goes, because, says))}
        </ul>
      </div>
    </Picture>
  );
};
