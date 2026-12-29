import { Copy, ExternalLink } from 'lucide-react';
import type { MenuItem } from '@/shared/ui/menu-types';
import { hrefOf, openTab } from './address';

/** What the menu of a record offers for its page. `path` comes from `routes`. */
export const openInNewTab = (path: string): MenuItem => ({
  label: 'Open in new tab',
  icon: ExternalLink,
  onSelect: () => openTab(path),
});

export const copyLink = (path: string): MenuItem => ({
  label: 'Copy link',
  icon: Copy,
  onSelect: () => void navigator.clipboard.writeText(window.location.origin + hrefOf(path)),
});
