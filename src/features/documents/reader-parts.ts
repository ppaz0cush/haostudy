import { createContext, use, type ComponentType, type ReactNode } from 'react';
import type { DocBlock, Id } from '@/domain';

/**
 * What a text needs of the place in which it is read. `DocumentReader` gives it that of the app, and the page for strangers has its own (`src/app/reader`): `Reader` and everything that it
 * consists of know neither the store nor the addresses of the app.
 */
export interface ReaderParts {
  /** The address at which a browser finds the file of a block. */
  addressOf: (url: string) => Promise<string>;
  Drawing: ComponentType<{ id: Id; caption: string; width: number | undefined }>;
  /** A block that a feature brings, such as a question. Undefined when nobody here knows it. */
  renderPlugged: (block: DocBlock) => ReactNode | undefined;
  /** For colors that are no variables. */
  theme: 'dark' | 'light';
}

export const ReaderPartsContext = createContext<ReaderParts | null>(null);

export function useReaderParts(): ReaderParts {
  const parts = use(ReaderPartsContext);
  if (!parts) throw new Error('A text is shown without what it needs: use DocumentReader');
  return parts;
}
