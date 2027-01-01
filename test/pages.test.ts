// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ADDRESS, EXAMPLES, post, service } from './helpers';

const get = (path: string, init?: RequestInit) => new Request(`${ADDRESS}${path}`, init);

describe('pages in a browser', () => {
  const ask = (origin: string, init: RequestInit = {}) =>
    service().answer(get('/cds-services', { ...init, headers: { origin } }));

  it('R24 lets a listed page read the answer, and answers the question before the request', async () => {
    const listed = await ask('https://page.example');
    expect(listed.status).toBe(200);
    expect(listed.headers.get('access-control-allow-origin')).toBe('https://page.example');
    const before = await service().answer(
      get('/cds-services/recorded-allergy', {
        method: 'OPTIONS',
        headers: { origin: 'https://page.example', 'access-control-request-method': 'POST' },
      }),
    );
    expect(before.status).toBe(204);
    expect(before.headers.get('access-control-allow-headers')).toBe('authorization, content-type');
    expect(before.headers.get('access-control-allow-methods')).toBe('GET, POST');
    expect(before.headers.get('access-control-allow-origin')).toBe('https://page.example');
  });

  it('R24 refuses every other page, and one that only looks alike', async () => {
    for (const origin of [
      'https://elsewhere.example',
      'https://page.example.elsewhere.example',
      'http://page.example',
      'null',
    ])
      for (const method of ['GET', 'OPTIONS']) {
        const response = await ask(origin, { method });
        expect(response.status, origin).toBe(403);
        expect(response.headers.get('access-control-allow-origin')).toBeNull();
      }
  });

  it('R24 refuses an unlisted page also with a valid signature', async () => {
    const response = await post(service(), 'same-medicine-twice', EXAMPLES[0].full(), {
      origin: 'https://elsewhere.example',
    });
    expect(response.status).toBe(403);
  });
});
