import { ImageOff } from 'lucide-react';
import type { ReactNode } from 'react';

/** Stands in the place of a drawing that cannot be shown. */
export function Unavailable({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <span className="flex min-h-24 items-center justify-center gap-2 rounded-md border border-dashed border-line px-4 text-fg-faint">
      <ImageOff size={16} aria-hidden /> {message}
      {children}
    </span>
  );
}
