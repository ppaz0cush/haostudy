const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const shortDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const longDate = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });
const dateTime = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

/** Compact age such as "5m ago", "3d ago" or "Nov 3". */
export function formatRelative(iso: string, now: number = Date.now()): string {
  const date = new Date(iso);
  const age = now - date.getTime();
  if (age < MINUTE) return 'just now';
  if (age < HOUR) return `${Math.floor(age / MINUTE)}m ago`;
  if (age < DAY) return `${Math.floor(age / HOUR)}h ago`;
  if (age < 14 * DAY) return `${Math.floor(age / DAY)}d ago`;
  return date.getFullYear() === new Date(now).getFullYear()
    ? shortDate.format(date)
    : longDate.format(date);
}

/** A day without a time, as it is stored: “2027-01-31” becomes “Jan 31, 2027”. */
export const formatDay = (day: string): string => longDate.format(new Date(`${day}T00:00`));

export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));

export const plural = (count: number, singular: string, pluralForm = `${singular}s`): string =>
  `${count.toLocaleString('en')} ${count === 1 ? singular : pluralForm}`;

const twoDigits = (value: number): string => String(value).padStart(2, '0');

/** What a clock shows, such as "4:05" or "1:12:30". */
export function formatClock(seconds: number): string {
  const [hours, minutes, rest] = [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    twoDigits(Math.floor(seconds % 60)),
  ];
  return hours > 0 ? `${hours}:${twoDigits(minutes)}:${rest}` : `${minutes}:${rest}`;
}

/** How long something took, such as "32 min" or "1 h 5 min". */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return 'under 1 min';
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [hours > 0 && `${hours} h`, rest > 0 && `${rest} min`].filter(Boolean).join(' ');
}

const UNITS = [
  ['gigabyte', 1e9],
  ['megabyte', 1e6],
  ['kilobyte', 1e3],
] as const;

/** "4.2 MB". A single kilobyte is the smallest that anybody wants to know about. */
export function formatSize(bytes: number): string {
  const [unit, size] = UNITS.find(([, minimum]) => bytes >= minimum) ?? UNITS[2];
  const maximumFractionDigits = unit === 'kilobyte' ? 0 : 1;
  return new Intl.NumberFormat('en', { style: 'unit', unit, maximumFractionDigits }).format(
    unit === 'kilobyte' ? Math.ceil(bytes / size) : bytes / size,
  );
}

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Why something failed, as a sentence for the user. */
export function reasonOf(error: unknown): string {
  const message = (error instanceof Error && error.message) || String(error);
  return /[.!?…]$/.test(message) ? message : `${message}.`;
}
