// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { RULES } from '../service/rules';
import { post, service } from './helpers';

describe('feedback', () => {
  const card = crypto.randomUUID();
  const at = '2026-12-31T10:00:05Z';
  const kept = (reason?: object) => ({
    card,
    outcome: 'overridden',
    outcomeTimestamp: at,
    ...(reason ? { overrideReason: reason } : {}),
  });
  const accepted = {
    card,
    outcome: 'accepted',
    outcomeTimestamp: at,
    acceptedSuggestions: [{ id: crypto.randomUUID() }],
  };
  const path = 'same-medicine-twice/feedback';

  it('R17 counts it for the rule whose address was called', async () => {
    const s = service();
    const reason = { reason: { code: 'changing-dose', system: 'x', display: 'y' } };
    const body = { feedback: [kept(reason), kept(), accepted] };
    expect((await post(s, path, body)).status).toBe(200);
    const counts = s.counts();
    expect(counts['same-medicine-twice']).toMatchObject({
      accepted: 1,
      overridden: 2,
      reasons: { 'changing-dose': 1, other: 1 },
    });
    expect(counts['recorded-allergy']).toMatchObject({ accepted: 0, overridden: 0 });
  });

  it('R17 drops free text and a reason that isn’t ours', async () => {
    const s = service();
    const words = 'Ms. Secret Person called about this';
    const body = {
      feedback: [
        kept({ reason: { code: 'changing-dose' }, userComment: words }),
        kept({ reason: { code: words } }),
        kept({ reason: { code: 'constructor' } }),
      ],
    };
    expect((await post(s, path, body)).status).toBe(200);
    expect(JSON.stringify(s.counts()) + s.lines.join()).not.toContain('Secret');
    expect(s.counts()['same-medicine-twice']?.reasons).toEqual({ 'changing-dose': 1, other: 2 });
  });

  it('R17 answers 400 when the shape is wrong, and counts nothing', async () => {
    const s = service();
    const without = { ...accepted, acceptedSuggestions: undefined };
    for (const body of [
      {},
      { feedback: [] },
      { feedback: [{ ...accepted, card: '7' }] },
      { feedback: [{ ...accepted, outcome: 'ignored' }] },
      { feedback: [{ ...accepted, outcomeTimestamp: 'today' }] },
      { feedback: [{ ...accepted, acceptedSuggestions: [] }] },
      { feedback: [without] },
      { feedback: [kept(), { ...kept(), card: undefined }] },
      { feedback: Array.from({ length: 101 }, () => kept()) },
    ])
      expect((await post(s, path, body)).status, JSON.stringify(body).slice(0, 90)).toBe(400);
    expect(s.counts()['same-medicine-twice']).toMatchObject({ accepted: 0, overridden: 0 });
  });

  it('R17 has an address for each rule', async () => {
    const s = service();
    for (const r of RULES)
      expect((await post(s, `${r.id}/feedback`, { feedback: [kept()] })).status).toBe(200);
  });
});
