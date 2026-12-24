import { ImageOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { resolveAttachmentUrl } from '@/data';

export function AttachmentImage({
  url,
  caption,
  width,
}: {
  url: string;
  caption: string;
  width?: number;
}) {
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    resolveAttachmentUrl(url).then(
      (resolved) => {
        if (current) setSource(resolved);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [url]);

  return (
    <figure className="doc-image">
      {failed ? (
        <div className="flex h-24 items-center justify-center gap-2 rounded-md border border-dashed border-line text-fg-faint">
          <ImageOff size={16} aria-hidden /> Image not available
        </div>
      ) : source ? (
        <img
          src={source}
          alt={caption}
          width={width}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="h-40 rounded-md bg-hover" />
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
