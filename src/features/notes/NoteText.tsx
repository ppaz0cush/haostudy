import { Fragment } from 'react';
import { readNote, type DocText } from '@/domain';
import { hrefOf, useFollowLink } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import './notes.css';

/** What an address in a note can lead to. Nothing else is ever followed. */
export const isLink = (href: string): boolean => /^(https?:|mailto:|\/)/.test(href);

/** A note as it looks, for where it can only be read. */
export function NoteText({ note, className }: { note: string; className?: string }) {
  const follow = useFollowLink();
  return (
    <div className={cn('note-text', className)}>
      {readNote(note).map(({ kind, number, content }, index) => (
        <p key={index} data-kind={kind} data-number={number}>
          {content.map((item, at) => {
            if (item.type !== 'link') return <Piece key={at} {...item} />;
            const words = item.content.map((piece, part) => <Piece key={part} {...piece} />);
            if (!isLink(item.href)) return <Fragment key={at}>{words}</Fragment>;
            return (
              <a
                key={at}
                href={hrefOf(item.href)}
                onClick={(event) => {
                  event.preventDefault();
                  follow(item.href, event);
                }}
              >
                {words}
              </a>
            );
          })}
        </p>
      ))}
    </div>
  );
}

function Piece({ text, styles }: DocText) {
  if (styles.code) return <code>{text}</code>;
  const words = styles.italic ? <em>{text}</em> : text;
  return styles.bold ? <strong>{words}</strong> : words;
}
