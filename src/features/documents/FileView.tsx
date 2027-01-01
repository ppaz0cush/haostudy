import { FileX, Paperclip } from 'lucide-react';
import { useState } from 'react';
import type { DocBlock } from '@/domain';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { Button } from '@/shared/ui/Button';
import { position } from './block-look';
import { fileName } from './file-name';
import { useReaderParts } from './reader-parts';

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
  width: number | undefined;
}

function Content({ kind, url, name, width }: ContentProps) {
  const { addressOf } = useReaderParts();
  const { value: source, problem, reload } = useLoaded(url, addressOf);
  const [isBroken, setBroken] = useState(false);
  const onError = () => setBroken(true);

  if (isBroken || (problem && !source)) {
    return (
      <div className="flex min-h-14 flex-wrap items-center justify-center gap-2 rounded-md border border-dashed border-line px-4 py-2 text-fg-muted">
        <FileX size={16} aria-hidden />
        <span>{name} is not available</span>
        {problem && <span className="text-fg-faint">{problem}</span>}
        <Button
          size="sm"
          onClick={() => {
            setBroken(false);
            reload();
          }}
        >
          Try again
        </Button>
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
          // One of his own is saved and never opened: it would belong to the app then, with every script in it.
          {...(isWebsite(url) ? { target: '_blank', rel: 'noopener' } : { download: name })}
        >
          <Paperclip size={16} aria-hidden /> {name}
        </a>
      );
  }
}

const isWebsite = (url: string): boolean => /^https?:/.test(url);
