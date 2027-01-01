import { Link } from 'react-router';
import { cn } from '@/shared/lib/cn';
import { CHAPTERS } from './chapters';
import { usePresentChapter } from './use-present-chapter';

const IDS = CHAPTERS.map(({ id }) => id);

/** For somebody who has forgotten something about the app: what everything is called, and what it does. Only in Tech and Life. */
export const HowItWorks = () => (
  <>
    {CHAPTERS.map(({ id, title, Content }) => (
      <section
        key={id}
        id={id}
        aria-label={title}
        // So that the arrow keys scroll it, and Tab goes on in it, after it was chosen in the list.
        tabIndex={-1}
        className="mb-11 scroll-mt-10 text-lg outline-none [&_b]:font-semibold [&>p]:mb-3 [&>ul]:mb-3 [&>ul]:list-disc [&>ul]:space-y-1 [&>ul]:pl-5 [&>ul]:marker:text-fg-faint"
      >
        <h2 className="mb-2 text-xl font-semibold">{title}</h2>
        <Content />
      </section>
    ))}
  </>
);

/** Below its name in the list of settings. */
export function ChapterList() {
  const present = usePresentChapter(IDS);
  return (
    <ul aria-label="Chapters" className="my-1 ml-3.5">
      {CHAPTERS.map(({ id, title }) => (
        <li key={id}>
          <Link
            to={`#${id}`}
            // Going back leads to where he came from, and not through all chapters.
            replace
            aria-current={id === present ? 'location' : undefined}
            className={cn(
              'block border-l-2 py-0.5 pr-1 pl-3 leading-5',
              id === present
                ? 'border-accent text-fg'
                : 'border-line text-fg-muted hover:border-line-strong hover:text-fg',
            )}
          >
            {title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
