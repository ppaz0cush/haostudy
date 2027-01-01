# practice

Going through a table view one concept at a time, only in Tech: answer without looking, open the page, rate yourself ([what it has to do](../../../docs/redesign/model.md#practice)). It takes the place of
`revision` and of attempts.

- **`startPractice`** begins it from everywhere. Which concepts come and in which order is in the domain (`conceptsForPractice`), and so is what a rating does (`recordResult`, `correctResult`).
- **`running-practice.ts`** only remembers where he is, in the browser and for all tabs. Every rating is stored at once as a result of its concept. So a reload goes on, and nothing is lost when this is
  lost. After going back, the result of this practice is corrected, and none is added.
- **Before the answer, only the name is shown.** Whatever else is added to the page comes after it, because it would help.

The sidebar shows `RunningPracticeLink` while a practice is going on, so that he finds back to it from every other page.

Two things are plugged in by `src/app/plugged-in.ts`: the button on every table view (`practiceAction`), and the results on the page of a concept (`practiceHistory`).
