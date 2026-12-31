import { changeWiki, copyContent, copyDrawing, readContent, saveDocument, useWiki } from '@/data';
import {
  addArticleCopy,
  headingsOf,
  nowIso,
  planArticleCopy,
  renamedLink,
  withDiagrams,
  withSceneLinks,
  withTextLinks,
  type Article,
  type DocBlock,
  type Id,
} from '@/domain';

interface CopyOptions {
  /** The name of the step for undo. */
  label: string;
  /** What is different about the copy itself. */
  changes: (source: Article) => Partial<Article>;
  onlyHeadings?: boolean;
  /** An empty article that becomes the copy. */
  into?: Id;
}

/** Remembers which block replaces which: links can lead to a heading. */
function noteBlocks(from: readonly DocBlock[], to: readonly DocBlock[], ids: Map<Id, Id>): void {
  from.forEach((block, index) => {
    const copy = to[index];
    if (!copy) return;
    ids.set(block.id, copy.id);
    noteBlocks(block.children, copy.children, ids);
  });
}

/**
 * Copies a whole article: its text, diagrams with their layers and notes, and tags. Links between them lead
 * to the copies. Nothing is added before everything could be read. Returns the id of the copy.
 */
export async function copyArticle(
  id: Id,
  { label, changes, onlyHeadings = false, into }: CopyOptions,
): Promise<Id> {
  const source = useWiki.getState().articles.get(id);
  if (!source) throw new Error('This wiki no longer exists');
  const plan = planArticleCopy(useWiki.getState(), source, { withDiagrams: !onlyHeadings });
  const { ids, boxNotes, layers } = plan;
  if (into) ids.set(id, into);

  const texts: { documentId: Id; blocks: DocBlock[] }[] = [];
  for (const { documentId } of [source, ...boxNotes]) {
    if (!documentId) continue;
    const text = await readContent('documents', documentId);
    if (!text) throw new Error('A text is no longer stored');
    const chosen = onlyHeadings ? headingsOf(text.blocks) : text.blocks;
    const blocks = await copyContent(chosen);
    noteBlocks(chosen, blocks, ids);
    texts.push({ documentId: ids.get(documentId)!, blocks });
  }
  const relink = (href: string) => renamedLink(href, ids);
  for (const { drawingId } of layers) {
    const copyId = await copyDrawing(drawingId, (content) => ({
      ...content,
      scene: withSceneLinks(content.scene, relink),
    }));
    ids.set(drawingId, copyId);
  }
  for (const { documentId, blocks } of texts) {
    saveDocument(documentId, withDiagrams(withTextLinks(blocks, relink), ids));
  }
  changeWiki(label, (tx) => addArticleCopy(tx, plan, changes(source), nowIso()));
  return ids.get(id)!;
}
