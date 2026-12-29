import type { DrawingContent } from '@/domain';
import { ApiError } from '../../http/errors';
import type { SceneChange } from '../schema';
import { arrange, canArrange, directionOf, growFrame, hasPlace } from './arrange';
import { connectedBy, enterFrame, reachEnds } from './arrows';
import { withoutKnown } from './describe';
import { isFrame, isLinear } from './elements';
import { placeWords } from './fit';
import { makeRoom, spread } from './lanes';
import { remove } from './remove';
import { Scene } from './scene';
import { refuse, writeArrow, writeShape } from './write';

/** The address of a concept or question. Fails for everything else. */
export type FindAddress = (id: string, elementId: string) => string;

const NO_LINKS: FindAddress = (_, elementId) => {
  throw refuse(elementId, 'has `linkTo`, which is only possible on a board that is a drawing');
};

/** What is not mentioned stays exactly as it was, unless it has to follow: words, arrows and frames. */
export function changeContent(
  content: DrawingContent,
  change: SceneChange,
  addressOf = NO_LINKS,
): DrawingContent {
  const scene = new Scene(content);
  const elements = (change.elements ?? [])
    .map((input) => withoutKnown(scene, input))
    .filter((input) => Object.keys(input).length > 1 || !scene.get(input.id));
  const sent = new Set(elements.map(({ id }) => id));
  if (sent.size < elements.length) {
    throw refuse(elements.find(({ id }) => !sent.delete(id))!.id, 'is there twice');
  }
  remove(scene, change.removeIds ?? [], elements);

  const isArrow = new Set(
    elements.flatMap(({ id, kind }) =>
      kind === 'arrow' || kind === 'line' || (!kind && isLinear(scene.get(id))) ? [id] : [],
    ),
  );
  // A frame takes along what is in it, so it moves first. Excalidraw expects a new one after everything that is in it.
  const orderOf = ({ id, kind }: (typeof elements)[number]) =>
    isFrame(scene.get(id)) ? 0 : kind === 'frame' ? 2 : 1;
  const homeless = elements
    .filter(({ id }) => !isArrow.has(id))
    .toSorted((one, other) => orderOf(one) - orderOf(other))
    .filter((input) => writeShape(scene, input));
  const connected = elements
    .filter(({ id }) => isArrow.has(id))
    .flatMap((input) => (writeArrow(scene, input) ? [input.id] : []));
  for (const { id, inside } of elements) {
    if (inside && !isFrame(scene.get(inside))) {
      throw refuse(id, `is inside "${inside}", which is not a frame`);
    }
  }

  for (const { id, linkTo } of elements) {
    if (linkTo !== undefined) scene.change(id, { link: linkTo ? addressOf(linkTo, id) : null });
  }

  if (change.arrange && !canArrange(scene)) {
    throw new ApiError(
      'inconsistent',
      'body.arrange: only up to 100 shapes, words and frames can be arranged, and nothing that is drawn freely or grouped, and no arrows with bends or loose ends. Move single elements by `x` and `y`',
    );
  }
  const isPlaced = elements.some(({ x, y }) => (x ?? y) !== undefined);
  const isRebuilt =
    connected.length + (change.removeIds?.length ?? 0) > 0 ||
    scene.list().some((element) => hasPlace(element) && scene.isMoved(element.id));
  const known = isRebuilt && !isPlaced ? directionOf(content) : undefined;
  // Arrows from above would cross the name of a frame, which stands there.
  const usual = scene.list().some(isFrame) ? 'right' : 'down';
  const direction = change.direction ?? known ?? usual;
  const isWhole = change.arrange || known !== undefined;
  const places = idsOf(isWhole ? scene.list().filter(hasPlace) : homeless);
  const side = direction === 'down' ? 'width' : 'height';
  const sized = new Set(idsOf(elements.filter((input) => input[side] !== undefined)));
  makeRoom(
    scene,
    places.filter((id) => !sized.has(id)),
    side,
  );
  arrange(scene, new Set(places), direction);

  for (const { id } of scene.list().filter(isFrame)) {
    if (scene.list().some(({ id: member, frameId }) => frameId === id && scene.isMoved(member))) {
      growFrame(scene, id, scene.get(id));
    }
  }
  const arrows = scene.list().filter(isLinear);
  spread(scene, isWhole ? idsOf(arrows) : connected);
  for (const arrow of arrows) {
    if (connected.includes(arrow.id) || connectedBy(arrow).some(scene.isMoved)) {
      reachEnds(scene, arrow.id);
      enterFrame(scene, arrow.id);
    }
  }
  for (const { id } of scene.list()) if (sent.has(id) || scene.isMoved(id)) placeWords(scene, id);
  return scene.toContent();
}

const idsOf = (elements: readonly { id: string }[]) => elements.map(({ id }) => id);
