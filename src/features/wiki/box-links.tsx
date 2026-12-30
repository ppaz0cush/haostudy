import { useWiki } from '@/data';
import { articleTitle, wikiLink, type Id, type Section } from '@/domain';
import { routes } from '@/navigation';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { placeOfArticle } from './article-actions';

/** What a box leads to, as the user calls it. Null for an address outside of the Wiki. */
export function nameOfBoxLink(href: string, sections: readonly Section[], here: Id): string | null {
  const link = wikiLink(href);
  if (!link) return null;
  const { articles, boxNotes } = useWiki.getState();
  if (link.type === 'note') {
    const note = boxNotes.get(link.id);
    return note ? note.title.trim() || 'Untitled note' : 'This note no longer exists';
  }
  if (link.id === here && link.blockId) {
    const section = sections.find(({ blockId }) => blockId === link.blockId);
    return section ? `${section.number} ${section.text}` : 'This part no longer exists';
  }
  const article = articles.get(link.id);
  return article ? articleTitle(article) : 'This article no longer exists';
}

interface BoxLinkPickerOptions {
  articleId: Id;
  sections: readonly Section[];
  onChosen: (link: string) => void;
}

/** Finds the heading or article that a box leads to. */
export function openBoxLinkPicker(anchor: PopupAnchor, options: BoxLinkPickerOptions): void {
  openPopover(anchor, (close) => <BoxLinkPicker {...options} onDone={close} />);
}

function BoxLinkPicker({
  articleId,
  sections,
  onChosen,
  onDone,
}: BoxLinkPickerOptions & { onDone: () => void }) {
  const { articles, boxNotes, diagrams } = useWiki();
  return (
    <OptionPicker
      label="Headings, notes and articles"
      placeholder="Find a heading, note or article…"
      multiple={false}
      options={[
        ...sections.map(({ blockId, number, text }) => ({
          value: routes.article(articleId, { blockId }),
          label: `${number} ${text}`,
          hint: 'Heading',
        })),
        ...[...boxNotes.values()]
          .filter(({ diagramId }) => diagrams.get(diagramId)?.ownerId === articleId)
          .map(({ id, title }) => ({
            value: routes.note(id),
            label: title.trim() || 'Untitled note',
            hint: 'Note',
          })),
        ...[...articles.values()].map((article) => ({
          value: routes.article(article.id),
          label: articleTitle(article),
          hint: placeOfArticle(articles, article.id) || 'Article',
        })),
      ]}
      value={[]}
      onChange={([link]) => link && onChosen(link)}
      onDone={onDone}
    />
  );
}
