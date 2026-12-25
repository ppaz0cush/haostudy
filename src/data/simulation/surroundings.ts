import { computerWith, runIn } from '../testing-computer';
import type { Connection } from './network';
import { COMPUTERS, type OpenTab, type World } from './world';

const MINUTE = 60_000;
const FEWEST_TABS = 2;
const MOST_TABS = 4;

/** The more often one is in the list, the more often it happens. */
const DISTURBANCES: Connection[] = [
  'offline',
  'offline',
  'offline',
  'loses answers',
  'loses answers',
  'server is full',
  'server fails',
];

export function changeConnection(world: World, tab: OpenTab): void {
  const { random } = world;
  tab.connection = random.chance(0.45) ? 'works' : random.pick(DISTURBANCES)!;
  world.log(`connection: ${tab.connection}`, tab.name);
}

export function changeSpace(world: World): void {
  const computer = computerWith(world.random.pick(COMPUTERS)!);
  if (computer.storage.isLimited) return world.giveSpace(computer);
  computer.storage.limit(world.random.below(3000));
  world.log(`little space on computer ${computer.number}`);
}

/** Computers disagree about the time, for example WSL and Windows after a pause. */
export function changeClock(world: World): void {
  const computer = computerWith(world.random.pick(COMPUTERS)!);
  computer.clockError += Math.round((world.random.next() - 0.5) * 20 * MINUTE);
  const seconds = Math.round(computer.clockError / 1000);
  world.log(`the clock of computer ${computer.number} is wrong by ${seconds} s`);
}

export function showOrHide(world: World, tab: OpenTab): void {
  const { place } = tab.app;
  place.isVisible = !place.isVisible;
  if (!place.isVisible) tab.handOver?.();
  world.log(place.isVisible ? 'is visible again' : 'goes to the background', tab.name);
  runIn(place, () => place.events.dispatchEvent(new Event('visibilitychange')));
}

export async function saveNow(world: World, tab: OpenTab): Promise<void> {
  const isSaved = await tab.app.persistence.flush();
  world.log(isSaved ? 'has saved' : 'could not save', tab.name);
}

export const checkNow = (_: World, tab: OpenTab): Promise<void> => tab.app.checkNow();

export async function openAnother(world: World): Promise<void> {
  if (world.tabs.length < MOST_TABS) await world.open(world.random.pick(COMPUTERS)!);
}

const reopen = async (world: World, tab: OpenTab): Promise<void> => {
  await world.wait(world.random.below(500));
  const isNeeded = world.tabs.length < FEWEST_TABS;
  if (isNeeded || world.random.chance(0.7)) await world.open(tab.app.place.computer.number);
};

export async function closeTab(world: World, tab: OpenTab): Promise<void> {
  if (world.close(tab)) await reopen(world, tab);
}

/** The battery is empty. The next tab finds what each of them has left. */
export async function switchOff(world: World, tab: OpenTab): Promise<void> {
  const { computer } = tab.app.place;
  world.log(`computer ${computer.number} is switched off`);
  for (const other of world.tabs) {
    if (other.app.place.computer === computer) await world.crash(other);
  }
  await world.wait(world.random.below(500));
  await world.open(computer.number);
}

export async function crash(world: World, tab: OpenTab): Promise<void> {
  await world.crash(tab);
  await reopen(world, tab);
}
