import type { Asked, Result } from '../shape';
import { notChecked } from './card';
import type { Advice, Rule } from './card';
import { asItStands, capital, dayIn, listed, nameIn } from './words';

const LOINC = 'http://loinc.org';
/** Creatinine in blood, the usual kidney test. */
const CREATININE = '2160-0';

/** Never happened, was a mistake, or has no result yet. */
const NO_RESULT: readonly string[] = ['cancelled', 'entered-in-error', 'registered'];
const FINAL: readonly string[] = ['final', 'amended', 'corrected'];

const isFinal = (r: Result) => FINAL.includes(r.status);
/** When it was taken. For a period that is its start. */
const dateOf = (r: Result): string | undefined =>
  r.effectiveDateTime ?? r.effectiveInstant ?? r.effectivePeriod?.start;

const HOUR = 3_600_000;
interface Taken {
  readonly result: Result;
  readonly date: string | undefined;
  /** With a time zone it’s one moment. Without one, the same day starts and ends at other hours elsewhere. */
  readonly zoned: boolean;
  readonly first: number;
  readonly last: number;
}

/** The first and the last moment a date can mean. “2026-12” may be the 1st or the 31st. */
function taken(result: Result): Taken {
  const date = dateOf(result);
  const zoned = date !== undefined && /T.+(Z|[+-]\d\d:\d\d)$/.test(date);
  const all = { result, date, zoned };
  if (date === undefined) return { ...all, first: NaN, last: NaN };
  if (date.includes('T')) {
    const at = Date.parse(zoned ? date : `${date}Z`);
    return { ...all, first: at, last: at };
  }
  const [year = 0, month, day] = date.split('-').map(Number);
  // Where the next day, month or year begins. Month 13 is the next January.
  const next = Date.UTC(
    year,
    month === undefined ? 12 : day === undefined ? month : month - 1,
    (day ?? 0) + 1,
  );
  return { ...all, first: Date.UTC(year, (month ?? 1) - 1, day ?? 1), last: next - 1 };
}

/** Certainly older, wherever the clock stood. Without a date nothing is certain, because NaN is never smaller. */
function older(a: Taken, b: Taken): boolean {
  if (a.zoned === b.zoned) return a.last < b.first;
  // Local clocks run from 12 hours behind to 14 hours ahead.
  return a.zoned ? a.last < b.first - 14 * HOUR : a.last + 12 * HOUR < b.first;
}
/** Each one that could be the newest. More than one means that the record doesn’t say. */
const couldBeNewest = (list: readonly Taken[]) =>
  list.filter((a) => !list.some((b) => older(a, b)));

const dayOf = (t: Taken) => (t.date === undefined ? undefined : dayIn(t.date));
/** The day, when all of them name the same one. */
const oneDay = (list: readonly Taken[]): string | undefined =>
  new Set(list.map(dayOf)).size === 1 && list[0] ? dayOf(list[0]) : undefined;

const isPreliminary = (t: Taken) => t.result.status === 'preliminary';
function inWords(t: Taken): string {
  const kind = isPreliminary(t)
    ? 'a preliminary one'
    : isFinal(t.result)
      ? 'a final one'
      : `one with the status ${asItStands(t.result.status)}`;
  return `${kind} ${t.date === undefined ? 'without a date we can read' : `from ${dayIn(t.date)}`}`;
}

function lastFinal(tests: readonly Taken[]): string {
  const last = couldBeNewest(tests.filter((t) => isFinal(t.result)));
  if (last.length === 0) return 'This check found no final one.';
  const day = oneDay(last);
  return day === undefined
    ? 'The dates don’t show which final one is the last.'
    : `The last final one is from ${day}.`;
}

const say = (summary: string, ...detail: readonly string[]): readonly Advice[] => [
  { indicator: 'info', summary, detail: ['Creatinine in blood.', ...detail].join(' ') },
];

function decide({ records }: Asked): readonly Advice[] {
  const sent = records
    .filter((r) => r.resourceType === 'Observation')
    .filter((r) => !NO_RESULT.includes(r.status));
  const tests = sent
    .filter((r) => (r.code.coding ?? []).some((c) => c.system === LOINC && c.code === CREATININE))
    .map(taken);
  if (sent.length > 0 && tests.length === 0)
    return [
      notChecked(
        capital(listed(sent.map((r) => `the test ${nameIn(r.code)}`))),
        'the newest one is final',
      ),
    ];

  const newest = couldBeNewest(tests);
  const [first] = newest;
  const open = newest.filter((t) => !isFinal(t.result));
  if (!first || open.length === 0) return [];
  // They may be kidney tests too, so the words above them don’t cover everything that was sent.
  const rest = sent.length > tests.length ? ['Other tests were sent, without a code we know.'] : [];
  const these = `These could be it: ${listed(newest.map(inWords))}.`;
  if (open.length < newest.length)
    return say(
      'The record doesn’t show which kidney test is the newest',
      these,
      'Please look yourself.',
      ...rest,
    );

  const state = open.every(isPreliminary) ? 'is preliminary' : 'isn’t marked as final';
  const day = oneDay(newest);
  const alone = tests.length === 1 && day === undefined;
  return say(
    alone
      ? `The only kidney test we found ${state}, without a date we can read`
      : `The newest kidney test ${state}${day ? `, from ${day}` : ''}`,
    newest.length > 1
      ? these
      : isPreliminary(first)
        ? 'It can still change.'
        : `The record gives its status as ${asItStands(first.result.status)}.`,
    lastFinal(tests),
    ...rest,
  );
}

export const newerResult: Rule = {
  id: 'newer-result-not-final',
  hook: 'patient-view',
  title: 'Newer result not final',
  description:
    'Says so when the newest kidney test isn’t final, or when the record doesn’t show which one is the newest. An example, not medical guidance.',
  needs: {
    key: 'kidneyTests',
    query: `Observation?patient={{context.patientId}}&code=${LOINC}|${CREATININE}`,
    called: 'kidney tests',
    kind: 'Observation',
  },
  reasons: {},
  decide,
};
