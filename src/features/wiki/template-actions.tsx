import { File, LayoutTemplate, Pencil } from 'lucide-react';
import { useId, useState, type SubmitEvent } from 'react';
import type { NavigateFunction } from 'react-router';
import { changeWiki, useWiki } from '@/data';
import {
  addArticle,
  articleTemplates,
  articleTitle,
  nowIso,
  withDescendants,
  type Article,
  type Id,
} from '@/domain';
import { routes } from '@/navigation';
import { textIn } from '@/shared/lib/form-text';
import { plural, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Checkbox } from '@/shared/ui/controls';
import { LineInput } from '@/shared/ui/Input';
import type { MenuItem, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { createArticle, openToWrite } from './article-actions';
import { copyArticle } from './copy-article';

const templates = () => articleTemplates(useWiki.getState().articles);

/** Creates a whole article from a template, without a title, and goes there to write it. */
export async function createFromTemplate(
  template: Article,
  navigate: NavigateFunction,
  parentId: Id | null = null,
): Promise<void> {
  try {
    const id = await copyArticle(template.id, {
      label: `New article from “${articleTitle(template)}”`,
      root: () => ({ title: '', parentId, order: Number.MAX_SAFE_INTEGER }),
    });
    openToWrite(id, navigate, parentId);
  } catch (error) {
    toast({ title: 'The article could not be created', description: reasonOf(error) });
  }
}

/** An article that nothing was written in becomes a copy of the template. It keeps its own title and tags. */
export async function fillFromTemplate(id: Id, template: Article): Promise<void> {
  const article = useWiki.getState().articles.get(id);
  if (!article) return;
  try {
    await copyArticle(template.id, {
      label: `Start with “${articleTitle(template)}”`,
      into: id,
      root: ({ topicIds }) => ({
        title: article.title,
        parentId: article.parentId,
        order: article.order,
        createdAt: article.createdAt,
        ...(article.isTemplate && { isTemplate: true }),
        topicIds: [...new Set([...article.topicIds, ...topicIds])],
      }),
    });
  } catch (error) {
    toast({ title: 'The template could not be used', description: reasonOf(error) });
  }
}

/** A blank article, or one of the templates. Without templates there is nothing to choose. */
export function openNewArticle(
  anchor: PopupAnchor,
  navigate: NavigateFunction,
  parentId: Id | null = null,
): void {
  const all = templates();
  if (all.length === 0) return createArticle(navigate, parentId);
  openMenu(anchor, [
    { label: 'Blank article', icon: File, onSelect: () => createArticle(navigate, parentId) },
    { type: 'separator' },
    { type: 'label', label: 'From a template' },
    ...all.map((template) => ({
      label: articleTitle(template),
      icon: LayoutTemplate,
      onSelect: () => void createFromTemplate(template, navigate, parentId),
    })),
  ]);
}

/** A template that is written from the beginning. */
export function createTemplateArticle(navigate: NavigateFunction): void {
  const { id } = changeWiki('Create template', (tx) =>
    addArticle(tx, { now: nowIso(), isTemplate: true }),
  );
  openToWrite(id, navigate);
}

/** For the menu of an article: makes a template of all of it, or uses the one that it is. */
export const templateItem = (
  article: Article,
  anchor: PopupAnchor,
  navigate: NavigateFunction,
): MenuItem =>
  article.isTemplate
    ? {
        label: 'Use template',
        icon: Pencil,
        onSelect: () => void createFromTemplate(article, navigate),
      }
    : {
        label: 'Save as template…',
        icon: LayoutTemplate,
        onSelect: () =>
          openPopover(anchor, (close) => (
            <SaveArticle
              // A title may have been written since the menu was opened.
              article={useWiki.getState().articles.get(article.id) ?? article}
              inner={withDescendants(useWiki.getState().articles, article.id).length - 1}
              navigate={navigate}
              onDone={close}
            />
          )),
      };

function SaveArticle({
  article,
  inner,
  navigate,
  onDone,
}: {
  article: Article;
  /** How many articles are in it. */
  inner: number;
  navigate: NavigateFunction;
  onDone: () => void;
}) {
  const [onlyHeadings, setOnlyHeadings] = useState(false);
  const [withInner, setWithInner] = useState(true);
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = textIn(event.currentTarget, 'name');
    if (!title) return;
    onDone();
    const options = { label: 'Save as template', onlyHeadings, withInner };
    const root = () => ({
      title,
      parentId: null,
      isTemplate: true,
      order: Number.MAX_SAFE_INTEGER,
    });
    copyArticle(article.id, { ...options, root }).then(
      (id) =>
        toast({
          title: `Saved the template “${title}”`,
          action: { label: 'Open', onClick: () => void navigate(routes.article(id)) },
        }),
      (error: unknown) =>
        toast({ title: `“${title}” could not be saved`, description: reasonOf(error) }),
    );
  };
  return (
    <form className="w-76 p-3" onSubmit={submit}>
      <LineInput
        name="name"
        aria-label="Name of the template"
        defaultValue={article.title.trim()}
        placeholder="Name of the template"
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        className="w-full"
      />
      <p className="mt-2 text-xs text-fg-faint">
        {onlyHeadings
          ? 'The headings and tags, without texts and diagrams.'
          : 'The whole article: text, diagrams with all layers and notes, and tags.'}
      </p>
      <div className="mt-2.5 flex flex-col gap-1.5">
        <Choice label="Only the headings" checked={onlyHeadings} onChange={setOnlyHeadings} />
        {inner > 0 && (
          <Choice
            label={`With the ${plural(inner, 'article')} inside`}
            checked={withInner}
            onChange={setWithInner}
          />
        )}
      </div>
      <Button type="submit" variant="primary" className="mt-3 w-full">
        Save template
      </Button>
    </form>
  );
}

function Choice({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <span className="flex items-center gap-2">
      <Checkbox id={id} label={label} checked={checked} onCheckedChange={onChange} />
      <label htmlFor={id}>{label}</label>
    </span>
  );
}
