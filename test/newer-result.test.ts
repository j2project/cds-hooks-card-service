// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { advice, kidney, list, viewing } from './helpers';

const tests = (...records: object[]) =>
  advice('newer-result-not-final', viewing({ kidneyTests: list(...records) }));
const LAST_OF_OCTOBER = 'The last final one is from October 5, 2026.';
const CANT_TELL = 'The record doesn’t show which kidney test is the newest';

describe('C3 a newer result that isn’t final', () => {
  it('names the day, and the last final one', () => {
    const [card, ...rest] = tests(
      kidney('final', '2026-10-05'),
      kidney('preliminary', '2026-12-29'),
      kidney('final', '2026-03-02'),
    );
    expect(rest).toEqual([]);
    expect(card).toEqual({
      indicator: 'info',
      summary: 'The newest kidney test is preliminary, from December 29, 2026',
      detail: `Creatinine in blood. It can still change. ${LAST_OF_OCTOBER}`,
    });
  });

  it('stays silent when a final one is newer, or there is none', () => {
    expect(tests(kidney('preliminary', '2026-10-05'), kidney('final', '2026-12-29'))).toEqual([]);
    expect(tests()).toEqual([]);
  });

  it.each(['final', 'amended', 'corrected'])('takes “%s” for final', (status) => {
    expect(tests(kidney('preliminary', '2026-12-01'), kidney(status, '2026-12-02'))).toEqual([]);
  });

  it.each(['cancelled', 'entered-in-error', 'registered'])('skips one that is “%s”', (status) => {
    expect(tests(kidney('final', '2026-10-05'), kidney(status, '2026-12-29'))).toEqual([]);
    expect(
      tests(kidney('preliminary', '2026-10-05'), kidney(status, '2026-12-29'))[0]?.summary,
    ).toContain('October 5, 2026');
  });

  it.each(['unknown', 'partial'])('repeats the status “%s”, and doesn’t explain it', (status) => {
    const [card] = tests(kidney(status, '2026-12-29'));
    expect(card?.summary).toBe(
      'The newest kidney test isn’t marked as final, from December 29, 2026',
    );
    expect(card?.detail).toBe(
      `Creatinine in blood. The record gives its status as “${status}”. This check found no final one.`,
    );
  });
});

describe('C3 when the dates don’t put two tests in order', () => {
  it.each<[string, string, string]>([
    ['on the same day', '2026-12-29', '2026-12-29'],
    ['when one names only the month', '2026-12-30', '2026-12'],
    ['when one names only the year', '2026-12-05', '2026'],
    ['when only one has a time', '2026-12-29', '2026-12-29T08:00:00Z'],
    ['at the same moment', '2026-12-29T08:00:00Z', '2026-12-29T00:00:00-08:00'],
    // A day without a time zone began in Asia, or it ends in the middle of the Pacific.
    ['when a day has no time zone', '2026-12-30T02:00:00Z', '2026-12-29'],
    ['when the other day began in the evening before', '2026-12-28T20:00:00Z', '2026-12-29'],
    ['when a moment has no time zone', '2026-12-29T12:00:00Z', '2026-12-29T09:00:00'],
    ['when a time zone doesn’t exist', '2026-12-29T12:00:00+99:99', '2026-12-01'],
  ])('says exactly that %s', (_, final, preliminary) => {
    const cards = tests(kidney('final', final), kidney('preliminary', preliminary));
    expect(cards).toHaveLength(1);
    expect(cards[0]?.summary).toBe(CANT_TELL);
    expect(cards[0]?.detail).toMatch(
      /^Creatinine in blood\. These could be it: a final one from .+ and a preliminary one from .+\. Please look yourself\.$/,
    );
  });

  it('goes by the time when both have one, also across time zones', () => {
    const early = kidney('preliminary', '2026-12-29T08:00:00-08:00');
    const [card] = tests(early, kidney('final', '2026-12-29T15:59:00Z'));
    expect(card?.summary).toContain('The newest kidney test is preliminary');
    expect(tests(early, kidney('final', '2026-12-29T16:01:00Z'))).toEqual([]);
    expect(
      tests(kidney('preliminary', '2026-12-29'), kidney('final', '2026-12-31T16:00:00Z')),
    ).toEqual([]);
  });

  it('is silent when every test that could be the newest is final', () => {
    const old = kidney('preliminary', '2026-10-05');
    expect(tests(old, kidney('final', '2026-12-29'), kidney('final', '2026-12-29'))).toEqual([]);
    expect(tests(old, kidney('final', '2026-12-29'), kidney('final', undefined))).toEqual([]);
  });

  it('names the newest as open when each one that could be it is open', () => {
    const [one] = tests(
      kidney('preliminary', '2026-12-29'),
      kidney('preliminary', '2026-12-29'),
      kidney('final', '2026-10-05'),
    );
    expect(one?.summary).toBe('The newest kidney test is preliminary, from December 29, 2026');
    expect(one?.detail).toContain(LAST_OF_OCTOBER);
    const [two] = tests(kidney('preliminary', '2026-12'), kidney('unknown', '2026-12-29'));
    expect(two?.summary).toBe('The newest kidney test isn’t marked as final');
    expect(two?.detail).toContain(
      'These could be it: a preliminary one from December 2026 and one with the status “unknown” from December 29, 2026.',
    );
  });

  it('doesn’t name a last final one when nobody can tell which it is', () => {
    const [card] = tests(
      kidney('preliminary', '2026-12-29'),
      kidney('final', '2026-10'),
      kidney('final', '2026-10-05'),
    );
    expect(card?.detail).toContain('The dates don’t show which final one is the last.');
  });
});

describe('C3 when a test has no date', () => {
  it('says that the newest one can’t be told', () => {
    const [card] = tests(kidney('preliminary', undefined), kidney('final', '2026-10-05'));
    expect(card?.summary).toBe(CANT_TELL);
    expect(card?.detail).toContain('a preliminary one without a date we can read and a final one');
    expect(tests(kidney('final', undefined), kidney('final', '2026-10-05'))).toEqual([]);
  });

  it('has a sentence of its own for a single test', () => {
    const [card] = tests(kidney('preliminary', undefined));
    expect(card?.summary).toBe(
      'The only kidney test we found is preliminary, without a date we can read',
    );
    expect(card?.detail).toBe(
      'Creatinine in blood. It can still change. This check found no final one.',
    );
    const [unknown] = tests(kidney('unknown', undefined));
    expect(unknown?.summary).toBe(
      'The only kidney test we found isn’t marked as final, without a date we can read',
    );
    expect(unknown?.detail).toContain('The record gives its status as “unknown”.');
  });

  it('reads a moment, and for a period its start', () => {
    const at = (change: object) => tests(kidney('preliminary', undefined, change))[0]?.summary;
    expect(at({ effectiveInstant: '2026-12-29T08:00:00Z' })).toContain('from December 29, 2026');
    const period = { effectivePeriod: { start: '2026-12-01', end: '2026-12-20' } };
    expect(at(period)).toContain('from December 1, 2026');
    // An end alone doesn’t say when it was taken.
    expect(at({ effectivePeriod: { end: '2026-12-20' } })).toContain('without a date');
  });
});

describe('R26 when no kidney test has a code we know', () => {
  const coded = (system: string, code: string, text: string) => ({
    code: { coding: [{ system, code }], text },
  });

  it.each<[string, object]>([
    ['another LOINC code', coded('http://loinc.org', '38483-4', 'Creatinine')],
    ['a code of another system', coded('https://codes.example', '2160-0', 'Creatinine')],
    ['no code', { code: { text: 'Creatinine' } }],
  ])('says “Not checked” for %s', (_, change) => {
    expect(tests(kidney('preliminary', '2026-12-29', change))).toEqual([
      {
        indicator: 'info',
        summary: 'Not checked: no code we know',
        detail:
          'The test “Creatinine” couldn’t be compared. Please look yourself whether the newest one is final.',
      },
    ]);
  });

  it('isn’t said beside a test that could be checked, or about one that never happened', () => {
    const other = coded('http://loinc.org', '38483-4', 'Creatinine');
    expect(tests(kidney('final', '2026-10-05'), kidney('final', '2026-12-29', other))).toEqual([]);
    expect(tests(kidney('cancelled', '2026-12-29', other))).toEqual([]);
    // But a card about the one we know says that there was more.
    const [card] = tests(kidney('preliminary', '2026-10-05'), kidney('final', '2026-12-29', other));
    expect(card?.detail).toMatch(/Other tests were sent, without a code we know\.$/);
  });
});
