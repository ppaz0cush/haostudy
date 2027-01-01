import type { ReactNode } from 'react';
import { hrefOf } from './address';
import { useFollowLink } from './follow-link';

/** A link in a text or a note of the app, for `TextLinkContext`. */
export function AppLink({ href, children }: { href: string; children: ReactNode }) {
  const follow = useFollowLink();
  return (
    <a
      href={hrefOf(href)}
      onClick={(event) => {
        event.preventDefault();
        follow(href, event);
      }}
    >
      {children}
    </a>
  );
}
