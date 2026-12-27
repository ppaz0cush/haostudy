import { ApiError } from '../../http/errors';
import type { ElementInput } from '../schema';
import { arrowsAt, connectedBy, release } from './arrows';
import { isFrame } from './elements';
import type { Element, Scene } from './scene';

const refuse = (id: string, problem: string): ApiError =>
  new ApiError('inconsistent', `body.removeIds: "${id}" ${problem}`);

/** `inputs` are written afterwards, and can connect an arrow with something else. */
export function remove(
  scene: Scene,
  ids: readonly string[],
  inputs: readonly ElementInput[],
): void {
  const keepsArrow = ({ id, startBinding }: Element, shapeId: string) => {
    if (ids.includes(id)) return false;
    const input = inputs.find((it) => it.id === id);
    return (startBinding?.elementId === shapeId ? input?.from : input?.to) === undefined;
  };
  for (const id of ids) {
    const element = scene.get(id);
    if (!element) throw refuse(id, 'does not exist');
    if (element.containerId) {
      throw refuse(id, `is the text of "${element.containerId}". Send that with \`words\`: ""`);
    }
    const arrows = arrowsAt(scene, id).filter((arrow) => keepsArrow(arrow, id));
    if (arrows.length > 0) {
      const names = arrows.map((arrow) => `"${arrow.id}"`).join(', ');
      throw refuse(
        id,
        `is still connected by ${names}. Remove these too, or connect them elsewhere`,
      );
    }
  }
  for (const id of ids) {
    const element = scene.get(id)!;
    scene.remove(scene.wordsOf(id)?.id ?? id);
    scene.remove(id);
    for (const shapeId of connectedBy(element)) release(scene, id, shapeId);
    if (!isFrame(element)) continue;
    for (const { id: member, frameId } of scene.list()) {
      if (frameId === id) scene.change(member, { frameId: null });
    }
  }
}
