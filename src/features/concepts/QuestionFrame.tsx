import { MessageCircleQuestion } from 'lucide-react';
import type { ReactNode } from 'react';

/** Around the words of a question on a page. They are like a title there, and not like a link in the text. */
export const QuestionFrame = ({ children }: { children: ReactNode }) => (
  <div className="my-0.5 flex items-start gap-2 rounded-md border border-line px-3 py-2 [&_a]:block [&_a]:text-fg! [&_a]:no-underline! [&_a]:hover:underline!">
    <MessageCircleQuestion size={16} aria-hidden className="mt-0.5 shrink-0 text-fg-faint" />
    <div className="min-w-0 flex-1 whitespace-pre-line">{children}</div>
  </div>
);
