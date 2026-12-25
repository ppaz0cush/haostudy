import { FileX, Paperclip } from 'lucide-react';
import { useEffect, useState } from 'react';
import { resolveAttachmentUrl } from '@/data';
import type { DocBlock } from '@/domain';
import { position } from './block-look';
import { fileName, isStoredFile } from './stored-files';

/** An image, video, recording or any other file, with its caption. */
export function FileView({ block }: { block: DocBlock }) {
  const { type, props } = block;
  const url = String(props.url ?? '');
  const caption = String(props.caption ?? '');
  return (
    <figure className="doc-file" data-kind={type} style={position(props)}>
      {url && (
        <Content
          key={url}
          kind={type}
          url={url}
          name={fileName(block)}
          isStored={isStoredFile(block)}
          width={typeof props.previewWidth === 'number' ? props.previewWidth : undefined}
        />
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

interface ContentProps {
  kind: string;
  url: string;
  name: string;
  isStored: boolean;
  width: number | undefined;
}

function Content({ kind, url, name, isStored, width }: ContentProps) {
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
  const onError = () => setFailed(true);

  if (failed) {
    return (
      <div className="flex min-h-14 items-center justify-center gap-2 rounded-md border border-dashed border-line px-4 text-fg-faint">
        <FileX size={16} aria-hidden /> {name} is not available
      </div>
    );
  }
  if (!source)
    return <div className={kind === 'image' ? 'h-40 w-60 rounded-md bg-hover' : 'h-8'} />;
  switch (kind) {
    case 'image':
      return <img src={source} alt={name} width={width} loading="lazy" onError={onError} />;
    // The user's own recordings come without subtitles.
    case 'video':
      // oxlint-disable-next-line jsx-a11y/media-has-caption
      return <video src={source} aria-label={name} width={width} controls onError={onError} />;
    case 'audio':
      // oxlint-disable-next-line jsx-a11y/media-has-caption
      return <audio src={source} aria-label={name} controls onError={onError} />;
    default:
      return (
        <a
          href={source}
          {...(isStored ? { download: name } : { target: '_blank', rel: 'noopener' })}
        >
          <Paperclip size={16} aria-hidden /> {name}
        </a>
      );
  }
}
