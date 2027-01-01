import { createContext, createElement, use, type ComponentType, type ReactNode } from 'react';

interface TextLinkProps {
  /** As it is stored: the address of a website, or a path in this workspace. */
  href: string;
  children: ReactNode;
}

const PlainLink = ({ href, children }: TextLinkProps) => (
  // Another page of the same website takes the place of this one.
  <a href={href} {...(!href.startsWith('/') && { target: '_blank', rel: 'noopener noreferrer' })}>
    {children}
  </a>
);

/** How a text follows its links. The app puts `AppLink` here, which opens a concept beside the page. Without that, they are ordinary links, as for somebody who only reads. */
export const TextLinkContext = createContext<ComponentType<TextLinkProps>>(PlainLink);

export const TextLink = (props: TextLinkProps) => createElement(use(TextLinkContext), props);
