const FORMAT = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

/** "10 Dec 2026, 08:45 UTC": one time zone for quakes from the whole world. */
export function formatQuakeTime(time: number): string {
  return `${FORMAT.format(time)} UTC`;
}
