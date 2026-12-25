/** How many backups stay: the last one of each of the last days, weeks and months in which there was one. */
const KEPT = { days: 7, weeks: 5, months: 12 };

const NAME = /^haostudy-(\d{4}-\d{2}-\d{2})-\d{4}-\d{2}\.zip$/;

/** When a backup was made, from its name. Null for everything that is not a good backup. */
function dayOfBackup(name: string): string | null {
  const day = NAME.exec(name)?.[1];
  return day && !Number.isNaN(Date.parse(day)) ? day : null;
}

/** Which files in a folder newer backups have replaced. Whatever else is there is not mentioned. */
export function findReplaced(names: readonly string[]): string[] {
  const latestFirst = names
    .filter((name) => dayOfBackup(name) !== null)
    .toSorted()
    .toReversed();
  const lastOfEach = (periodOf: (day: string) => string, limit: number) => {
    const last = new Map<string, string>();
    for (const name of latestFirst) {
      const period = periodOf(dayOfBackup(name)!);
      if (!last.has(period)) last.set(period, name);
    }
    return [...last.values()].slice(0, limit);
  };
  const kept = new Set([
    ...lastOfEach((day) => day, KEPT.days),
    ...lastOfEach(mondayBefore, KEPT.weeks),
    ...lastOfEach((day) => day.slice(0, 7), KEPT.months),
  ]);
  return latestFirst.filter((name) => !kept.has(name));
}

function mondayBefore(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
