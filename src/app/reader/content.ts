import { PUBLIC_CONTENT, type PublicConcept, type PublicDrawing } from '@/contract/public';
import { EMPTY_DRAWING, type Id } from '@/domain';
import { loadExcalidrawPicture } from '@/features/drawings/reader';

/** What the server has put into the page. Null when somebody opens the page without that. */
function readContent(): PublicConcept | null {
  const text = document.getElementById(PUBLIC_CONTENT)?.textContent;
  return text ? (JSON.parse(text) as PublicConcept) : null;
}
export const concept = readContent();

async function fetchFromPage(path: string): Promise<Response> {
  const answer = await fetch(`/${concept!.id}/${path}`).catch(() => null);
  if (answer?.ok) return answer;
  // When he has stopped sharing the page, or changed it, a drawing is not there any more.
  throw new Error(
    answer?.status === 404 ? 'It is not on this page any more.' : 'The server is not reachable.',
  );
}

export interface ShownDrawing extends PublicDrawing {
  /** Only of one that Excalidraw draws. */
  picture: { svg: string; width: number; height: number } | null;
}

/**
 * Excalidraw draws here, in the browser of the visitor: the picture that the app has stored can be older than the drawing, and can have links that lead to what is private. All other
 * kinds are drawn from what the server has sent.
 */
export async function readDrawing(id: Id): Promise<ShownDrawing> {
  const shown = (await (await fetchFromPage(id)).json()) as PublicDrawing;
  const { content } = shown;
  if (content.format !== EMPTY_DRAWING.format || content.scene === null) {
    return { ...shown, picture: null };
  }
  const renderPicture = await loadExcalidrawPicture();
  const picture = await renderPicture(
    { formatVersion: 1, plainText: '', ...content },
    async (file) => (await fetchFromPage(`${id}/${file}`)).blob(),
  );
  return { ...shown, picture };
}
