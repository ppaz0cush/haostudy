import { useEffect, useState } from 'react';
import { isSame } from '@/data';
import type { DrawingContent } from '@/domain';
import { reasonOf } from '@/shared/lib/format';
import { useResolvedTheme } from '@/shared/preferences';
import { Loading } from '@/shared/ui/feedback';
import { drawPicture } from './picture';
import { Unavailable } from './Unavailable';

interface Drawn {
  of: DrawingContent;
  picture?: { url: string; width: number };
  problem?: string;
}

/** Shows content of a drawing that is not the stored one, for example an earlier version. */
export function DrawingPicture({ content }: { content: DrawingContent }) {
  const theme = useResolvedTheme();
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const isEmpty = content.scene === null;

  useEffect(() => {
    if (isEmpty) return;
    let isWanted = true;
    drawPicture(content, theme).then(
      (picture) => isWanted && setDrawn({ of: content, picture }),
      (error: unknown) => isWanted && setDrawn({ of: content, problem: reasonOf(error) }),
    );
    return () => {
      isWanted = false;
    };
  }, [content, isEmpty, theme]);

  // The picture of other content is never shown in the meantime.
  const { picture, problem }: Partial<Drawn> = drawn && isSame(drawn.of, content) ? drawn : {};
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
