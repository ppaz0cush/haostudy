import { StrictMode, useEffect, useSyncExternalStore } from 'react';
import type { DocBlock } from '@/domain';
import { QuestionFrame } from '@/features/concepts/reader';
import { Reader, ReaderPartsContext } from '@/features/documents/reader';
import { MermaidLink } from '@/features/mermaid/reader';
import { NoteReader } from '@/features/notes/reader';
import { TextLink } from '@/shared/ui/TextLink';
import { concept } from './content';
import { PublicDrawing } from './PublicDrawing';

const light = window.matchMedia('(prefers-color-scheme: light)');
function onThemeChange(listener: () => void): () => void {
  light.addEventListener('change', listener);
  return () => light.removeEventListener('change', listener);
}
/** That of the visitor, also when he changes it. */
function useTheme(): 'light' | 'dark' {
  const theme = useSyncExternalStore(onThemeChange, () => (light.matches ? 'light' : 'dark'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return theme;
}

/** A concept as strangers see it: its name and its page, and nothing around them. It knows nothing of the app, only what the server has sent. */
export function ReaderRoot() {
  const theme = useTheme();
  const renderPlugged = ({ type, props }: DocBlock) => {
    const { text = '', href, code = '', name = '' } = props as Record<string, string | undefined>;
    switch (type) {
      case 'question':
        return (
          <QuestionFrame>{href ? <TextLink href={href}>{text}</TextLink> : text}</QuestionFrame>
        );
      case 'mermaid':
        return <MermaidLink {...{ code, name, theme }} />;
      default:
        return undefined;
    }
  };
  return (
    <StrictMode>
      <ReaderPartsContext
        value={{ addressOf: async (url) => url, Drawing: PublicDrawing, renderPlugged, theme }}
      >
        <main className="mx-auto max-w-(--doc-width) px-6 pt-10 pb-24 sm:px-8">
          <h1 className="mb-6 text-2xl font-semibold wrap-anywhere whitespace-pre-line">
            {concept?.title ?? 'There is no page at this address.'}
          </h1>
          {concept && <Reader blocks={concept.blocks} />}
        </main>
        <NoteReader />
      </ReaderPartsContext>
    </StrictMode>
  );
}
