import type { Asked, Result } from '../shape';
import type { Advice, Rule } from './card';
import { dayIn } from './words';

const LOINC = 'http://loinc.org';
/** Creatinine in blood, the usual kidney test. */
const CREATININE = '2160-0';

/** Never happened, was a mistake, or has no result yet. */
const NO_RESULT: readonly string[] = ['cancelled', 'entered-in-error', 'registered'];
const FINAL: readonly string[] = ['final', 'amended', 'corrected'];

const isFinal = (r: Result) => FINAL.includes(r.status);
const dateOf = (r: Result): string | undefined =>
  r.effectiveDateTime ?? r.effectivePeriod?.end ?? r.effectivePeriod?.start;

/** The first or the last moment a date can mean. “2026-12” may be the 1st or the 31st. */
function moment(date: string, edge: 'first' | 'last'): number {
  if (date.includes('T')) return Date.parse(/(Z|[+-]\d\d:\d\d)$/.test(date) ? date : `${date}Z`);
  const [year = 0, month = edge === 'first' ? 1 : 12, day] = date.split('-').map(Number);
  if (edge === 'first') return Date.UTC(year, month - 1, day ?? 1);
  // Day 0 of the next month is the last day of this one.
  return day === undefined
    ? Date.UTC(year, month, 0, 23, 59, 59)
    : Date.UTC(year, month - 1, day, 23, 59, 59);
}

interface Dated {
  readonly result: Result;
  readonly date: string;
  readonly at: number;
}
const newest = (list: readonly Result[], edge: 'first' | 'last') =>
  list
    .map((result): Dated => {
      const date = dateOf(result) ?? '';
      return { result, date, at: moment(date, edge) };
    })
    .reduce<Dated | null>((best, x) => (!best || x.at > best.at ? x : best), null);

const say = (summary: string, detail: string): readonly Advice[] => [
  { indicator: 'info', summary, detail },
];

function decide({ records }: Asked): readonly Advice[] {
  const tests = records
    .filter((r) => r.resourceType === 'Observation')
    .filter((r) => (r.code.coding ?? []).some((c) => c.system === LOINC && c.code === CREATININE))
    .filter((r) => !NO_RESULT.includes(r.status));
  const open = tests.filter((r) => !isFinal(r));
  if (open.length === 0) return [];
  if (tests.some((r) => dateOf(r) === undefined))
    return say(
      'A kidney test isn’t final, and one has no date',
      'So the record doesn’t show which one is the newest. Please look yourself.',
    );

  // When two dates can’t be told apart, the open one counts as newer. Silence would hide it.
  const last = newest(open, 'last');
  const final = newest(tests.filter(isFinal), 'first');
  if (!last || (final && final.at > last.at)) return [];
  const before = final
    ? `The last final one is from ${dayIn(final.date)}.`
    : 'No final one was sent along.';
  return last.result.status === 'preliminary'
    ? say(
        `The newest kidney test is preliminary, from ${dayIn(last.date)}`,
        `Creatinine in blood. It can still change. ${before}`,
      )
    : say(
        `The record doesn’t say whether the newest kidney test is final, from ${dayIn(last.date)}`,
        `Creatinine in blood. ${before}`,
      );
}

export const newerResult: Rule = {
  id: 'newer-result-not-final',
  hook: 'patient-view',
  title: 'Newer result not final',
  description:
    'Says so when the newest kidney test is still preliminary. An example, not medical guidance.',
  needs: {
    key: 'kidneyTests',
    query: `Observation?patient={{context.patientId}}&code=${LOINC}|${CREATININE}`,
    called: 'kidney tests',
    kind: 'Observation',
  },
  reasons: {},
  decide,
};
