import { TODAY } from '../record-system';

/** Dates belong to the record, so they’re written out without a clock or a time zone. */
const FORMAT = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
export const day = (date: string): string => FORMAT.format(new Date(`${date}T00:00:00Z`));

/** Full years on the made-up day of this record system. */
export function ageOf(born: string): number {
  const years = Number(TODAY.slice(0, 4)) - Number(born.slice(0, 4));
  return TODAY.slice(5) < born.slice(5) ? years - 1 : years;
}
