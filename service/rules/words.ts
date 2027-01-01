import { RXNORM, ingredientsOf } from '../ingredients';
import type { Concept, Medicine } from '../shape';

/**
 * The one door for text that came with a record. A card shows it as a name, between quotes.
 * Only letters, digits and a few signs get through: no invisible characters, and nothing that another
 * record system could draw as a link or a heading.
 */
export function plain(text: string): string {
  const clean = text
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N} .,/%()+:&'’-]/gu, ' ')
    .replace(/\/{2,}/g, '/')
    .replace(/\bwww\./gi, 'www ')
    .replace(/ {2,}/g, ' ')
    .trim();
  const letters = Array.from(clean);
  return letters.length > 80 ? `${letters.slice(0, 79).join('')}…` : clean;
}

/** What the record calls it, or a plain statement that it has no name. */
export function nameIn(concept: Concept | undefined, other?: string): string {
  const said = [concept?.text, ...(concept?.coding ?? []).map((c) => c.display), other];
  const name = said.map((s) => plain(s ?? '')).find((s) => s !== '');
  return name ? `“${name}”` : 'without a name';
}
/** A status or a kind that this service doesn’t know. It’s repeated and never explained. */
export const asItStands = (status: string): string => `“${plain(status)}”`;
export const nameOfMedicine = (m: Medicine): string =>
  nameIn(m.medicationCodeableConcept, m.medicationReference?.display);

/** The ingredients behind a record’s codes. Null: no code is one the table knows. Names are never compared. */
export function ingredientsIn(concept: Concept | undefined): readonly string[] | null {
  const found = (concept?.coding ?? []).flatMap((c) =>
    c.system === RXNORM && c.code !== undefined ? (ingredientsOf(c.code) ?? []) : [],
  );
  return found.length > 0 ? [...new Set(found)] : null;
}

/** An order that counts: not finished, not a mistake, not only a plan, and not “don’t give this”. */
const OVER: readonly string[] = ['cancelled', 'completed', 'entered-in-error', 'stopped'];
const NOT_AN_ORDER: readonly string[] = ['proposal', 'plan', 'option'];
export const isOrder = (m: Medicine): boolean =>
  !OVER.includes(m.status) && !NOT_AN_ORDER.includes(m.intent ?? '') && m.doNotPerform !== true;

const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' ',
  );

/** As exact as the record, and in its own time zone. A date is never moved to the clock of this computer. */
export function dayIn(date: string): string {
  const [year = '', month, day] = date.slice(0, 10).split('-');
  const name = month === undefined ? undefined : MONTHS[Number(month) - 1];
  if (name === undefined) return year;
  return day === undefined ? `${name} ${year}` : `${name} ${Number(day)}, ${year}`;
}

/** “a”, “a and b”, “a, b and 3 more”. A long list would bury the card. */
export function listed(items: readonly string[], most = 4): string {
  const shown = items.slice(0, most);
  const rest = items.length - shown.length;
  if (rest > 0) return `${shown.join(', ')} and ${rest} more`;
  return shown.length < 2
    ? shown.join('')
    : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1) ?? ''}`;
}
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
