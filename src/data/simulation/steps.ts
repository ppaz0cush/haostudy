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
  { weight: 5, run: records.addConcept },
  { weight: 3, run: records.addQuestion },
  { weight: 2, run: records.addTopic },
  { weight: 2, run: records.addBoard },
  { weight: 2, run: records.addSubpage },
  { weight: 1, run: records.moveAnySubpage },
  { weight: 4, run: records.putOnSubpage },
  { weight: 1, run: records.removeSubpage },
  { weight: 8, run: records.editConcept },
  { weight: 6, run: records.editQuestion },
  { weight: 2, run: records.removeConcept },
  { weight: 2, run: records.removeQuestion },
  { weight: 1, run: records.removeTopic },
  { weight: 1, run: records.removeBoard },
  { weight: 3, run: records.connectConcepts },
  { weight: 1, run: records.editConnection },
  { weight: 1, run: records.removeConnection },
  { weight: 3, run: records.placeConcept },
  { weight: 1, run: records.moveNode },
  { weight: 1, run: records.removeNode },
  { weight: 2, run: records.drawFrame },
  { weight: 2, run: records.changeFrame },
  { weight: 1, run: records.removeFrame },
  { weight: 5, run: records.reviewQuestion },
  { weight: 1, run: records.correctAnyReview },
  { weight: 2, run: records.attemptQuestion },
  { weight: 1, run: records.finishAttempt },
  { weight: 0.5, run: records.throwAwayAttempt },

  { weight: 15, run: texts.writeText },
  { weight: 2, run: texts.addFile },
  { weight: 1, run: texts.addDrawing },
  { weight: 1.5, run: texts.addDrawnBoard },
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
  { weight: 0.3, run: program.programAddsReview, isElsewhere: true },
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
