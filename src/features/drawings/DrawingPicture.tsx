import { useEffect, useState } from 'react';
import type { DrawingContent } from '@/domain';
import { useResolvedTheme } from '@/shared/preferences';
import { Loading } from '@/shared/ui/feedback';
import { drawPicture } from './picture';
import { Unavailable } from './Unavailable';

/** Shows content of a drawing that is not the stored one, for example an earlier version. */
export function DrawingPicture({ content }: { content: DrawingContent }) {
  const theme = useResolvedTheme();
  const [picture, setPicture] = useState<{ url: string; width: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isEmpty = content.scene === null;

  useEffect(() => {
    if (isEmpty) return;
    let isWanted = true;
    let url: string | null = null;
    const draw = async () => {
      const next = await drawPicture(content, theme);
      if (!isWanted) return URL.revokeObjectURL(next.url);
      url = next.url;
      setPicture(next);
      setProblem(null);
    };
    draw().catch((error: unknown) => isWanted && setProblem(String(error)));
    return () => {
      isWanted = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [content, isEmpty, theme]);

  if (isEmpty) return <Unavailable message="The drawing is empty" />;
  if (problem) return <Unavailable message={`The picture could not be shown. ${problem}`} />;
  if (!picture) return <Loading label="Drawing…" />;
  return (
    <img
      src={picture.url}
      alt={content.plainText.replaceAll('\n', ', ').slice(0, 200) || 'Drawing without text'}
      style={{ width: picture.width }}
      className="h-auto max-w-full"
    />
  );
}
