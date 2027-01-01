import { cn } from '@/shared/lib/cn';
import { CELL_TEXT } from '@/shared/ui/data-table';

/** What the user has written, with his line breaks: in a cell up to the height of a row, and everything in the tooltip. */
export const WrittenText = ({ text }: { text: string }) => (
  <span title={text} className={cn(CELL_TEXT, 'text-fg-muted')}>
    {text}
  </span>
);
