import * as history from './history';
import * as program from './program';
import * as records from './records';
import * as surroundings from './surroundings';
import * as texts from './texts';
import type { OpenTab, World } from './world';

interface Step {
  /** How often it happens, compared with the others. */
  weight: number;
  /** Does nothing when it is not possible, for example when there is nothing to delete. The tab is busy until it is done. */
  run: (world: World, tab: OpenTab) => void | Promise<void>;
  /** Then it goes on by itself, and the tab does not wait for it. */
  isElsewhere?: boolean;
}

/** Everything that can happen. For something new, add a line here. What it writes has to come from `world.words`. */
const STEPS: readonly Step[] = [
  { weight: 6, run: records.addConcept },
  { weight: 2, run: records.addTopic },
  { weight: 1, run: records.moveAnyTopic },
  { weight: 1, run: records.removeTopic },
  { weight: 2, run: records.addFolder },
  { weight: 2, run: records.moveAnyFolder },
  { weight: 1, run: records.removeFolder },
  { weight: 3, run: records.addTableView },
  { weight: 2, run: records.moveAnyTableView },
  { weight: 1, run: records.removeTableView },
  { weight: 2, run: records.changeKinds },
  { weight: 2, run: records.changeFields },
  { weight: 4, run: records.writeInField },
  { weight: 12, run: records.editConcept },
  { weight: 3, run: records.removeConcept },
  { weight: 4, run: records.drawLine },
  { weight: 1, run: records.editLine },
  { weight: 1, run: records.removeLine },
  { weight: 6, run: records.practice },
  { weight: 1, run: records.correctAnyResult },

  { weight: 15, run: texts.writeText },
  { weight: 2, run: texts.addFile },
  { weight: 1, run: texts.addDrawing },
  { weight: 3, run: texts.draw },

  { weight: 4, run: history.undo },
  { weight: 2, run: history.redo },
  { weight: 2, run: history.restoreFromTrash },
  { weight: 2, run: history.restoreVersion },
  { weight: 0.3, run: history.makeBackup },
  { weight: 0.4, run: history.replaceEverything },
  { weight: 0.4, run: history.bringBack },

  { weight: 6, run: surroundings.changeConnection },
  { weight: 1, run: surroundings.changeSpace, isElsewhere: true },
  { weight: 1, run: surroundings.changeClock, isElsewhere: true },
  { weight: 2, run: surroundings.showOrHide },
  { weight: 6, run: surroundings.saveNow },
  { weight: 2, run: surroundings.checkNow },
  { weight: 2, run: surroundings.openAnother, isElsewhere: true },
  { weight: 1, run: surroundings.closeTab },
  { weight: 1, run: surroundings.crash },
  { weight: 1, run: surroundings.switchOff },

  { weight: 0.6, run: program.programAddsConcept, isElsewhere: true },
  { weight: 0.8, run: program.programEditsConcept, isElsewhere: true },
  { weight: 0.2, run: program.programDeletesConcept, isElsewhere: true },
  { weight: 0.5, run: program.programAddsText, isElsewhere: true },
  { weight: 0.7, run: program.programEditsText, isElsewhere: true },
  { weight: 0.3, run: program.programAddsResult, isElsewhere: true },
  { weight: 0.5, run: program.programRestoresFromTrash, isElsewhere: true },
  { weight: 0.5, run: program.programRestoresVersion, isElsewhere: true },
];
const TOTAL = STEPS.reduce((sum, { weight }) => sum + weight, 0);

function pickStep(world: World): Step {
  let place = world.random.next() * TOTAL;
  return STEPS.find(({ weight }) => (place -= weight) < 0) ?? STEPS[0]!;
}

/** Lets one thing happen in one of the tabs that are not waiting for something. */
export function takeStep(world: World): void {
  const tab = world.random.pick(world.tabs.filter(({ isBusy }) => !isBusy));
  const { run, isElsewhere } = pickStep(world);
  if (!tab) return;
  const work = run(world, tab);
  if (!work) return;
  tab.isBusy = !isElsewhere;
  work.then(
    () => (tab.isBusy = false),
    (error: unknown) => {
      tab.isBusy = false;
      // Being offline is part of the game. The app tells the user in words; anything else is a mistake in the code.
      if (error instanceof TypeError) world.problems.push(String(error.stack));
      else world.log(`${run.name} fails: ${String(error)}`, tab.name);
    },
  );
}
