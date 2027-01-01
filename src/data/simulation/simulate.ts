import { runIn } from '../testing-computer';
import { simulateTime } from '../testing-clock';
import { resetBrowser } from '../testing-tabs';
import { findProblems } from './checks';
import { follow } from './follow';
import { addConcept, addFolder, addTableView, addTopic } from './records';
import { makeRepeatable } from './repeatable';
import { takeStep } from './steps';
import { COMPUTERS, World } from './world';

const STEPS = 150;
const BREAK = 10 * 60_000;

export interface Result {
  problems: string[];
  /** What has happened, in lines that people can read. */
  lines: string[];
  /** How many texts were typed. */
  typed: number;
}

/**
 * Lets a random history happen from beginning to end. The same seed always leads to the same one. The lines also tell
 * where a word is if there is one to follow.
 */
export async function simulate(seed: number, wordToFollow?: string): Promise<Result> {
  const clock = simulateTime();
  makeRepeatable(seed);
  let world: World | undefined;
  const live = async (): Promise<string[]> => {
    await resetBrowser();
    world = new World(seed, clock);
    const look = wordToFollow ? follow(world, wordToFollow) : async () => {};
    await begin(world);
    for (let step = 0; step < STEPS; step++) {
      takeStep(world);
      await world.wait(pause(world));
      await look();
    }
    await end(world);
    await look();
    return findProblems(world);
  };
  const problems = await clock
    .until(live())
    .catch((error: unknown) => [error instanceof Error ? String(error.stack) : String(error)]);
  return { problems, lines: world?.lines ?? [], typed: world?.words.size ?? 0 };
}

async function begin(world: World): Promise<void> {
  for (const computer of [1, 1, 2]) await world.open(computer);
  const [tab] = world.tabs;
  for (const add of [addTopic, addConcept, addConcept, addFolder, addTableView]) add(world, tab!);
}

/**
 * People do several things at once, or nothing for a while. Then the app saves and asks what is new. During a break, it
 * tries to save again and again.
 */
function pause({ random }: World): number {
  const kind = random.next();
  if (kind < 0.3) return 0;
  if (kind < 0.6) return random.below(50);
  if (kind < 0.9) return random.below(1000);
  if (kind < 0.99) return random.below(10_000);
  return random.below(BREAK);
}

/**
 * From now on everything works. So whatever is still missing, wrong or not saved after a while will stay like that.
 * The new tabs find what closed ones have left.
 */
async function end(world: World): Promise<void> {
  world.log('--- Nothing is disturbed any more');
  const repair = () => {
    for (const { storage } of world.computers()) storage.limit(Infinity);
    for (const tab of world.tabs) {
      const { place } = tab.app;
      tab.connection = 'works';
      place.isVisible = true;
      tab.handOver?.();
      runIn(place, () => place.events.dispatchEvent(new Event('online')));
    }
  };
  repair();
  for (const computer of COMPUTERS) await world.open(computer);
  await world.wait(60_000);
  repair();
  await world.wait(60_000);
}
