// @vitest-environment node
import { createServer } from 'node:http';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { describe, expect, it } from 'vitest';
import { ADDRESS, EXAMPLES, NOW, SENDER, pair, publicKey, service, signature } from './helpers';
import type { Signing } from './helpers';

const [{ id, full }] = EXAMPLES;
const send = (s: ReturnType<typeof service>, authorization: string | null, to: string = id) =>
  s.answer(
    new Request(`${ADDRESS}/cds-services/${to}`, {
      method: 'POST',
      headers: authorization === null ? {} : { authorization },
      body: JSON.stringify(full()),
    }),
  );
const status = async (change: Signing) =>
  (await send(service(), `Bearer ${await signature(id, change)}`)).status;

const stranger = await generateKeyPair('ES384');

describe('the signature', () => {
  it('R3 lets a right one through, with ES384 and with RS384', async () => {
    expect(await status({})).toBe(200);
    const rsa = await generateKeyPair('RS384');
    const keys = [publicKey, { ...(await exportJWK(rsa.publicKey)), kid: 'two' }];
    const s = service({ senders: [{ name: SENDER, keys }] });
    const token = await signature(id, {
      key: rsa.privateKey,
      header: { alg: 'RS384', kid: 'two' },
    });
    expect((await send(s, `Bearer ${token}`)).status).toBe(200);
  });

  it('R3 answers 401 without one, and says no more than that', async () => {
    for (const header of [null, '', 'Bearer', 'Bearer x', 'Bearer a.b.c', 'Basic dGVzdA==']) {
      const response = await send(service(), header);
      expect(response.status, header ?? 'none').toBe(401);
      expect(response.headers.get('www-authenticate')).toBe('Bearer');
      expect(await response.json()).toEqual({
        message: 'The signature is missing, or it isn’t valid here.',
      });
    }
  });

  it('R3 refuses a stranger’s key, also under a known name', async () => {
    expect(await status({ key: stranger.privateKey })).toBe(401);
  });

  it('R3 refuses a sender who isn’t known', async () => {
    expect(await status({ issuer: 'https://elsewhere.example' })).toBe(401);
    expect(await status({ issuer: 'constructor' })).toBe(401);
  });

  it('R3 refuses a signature for another service, for the whole server and for feedback', async () => {
    for (const audience of [
      `${ADDRESS}/cds-services/recorded-allergy`,
      `${ADDRESS}/cds-services`,
      ADDRESS,
      `${ADDRESS}/cds-services/${id}/feedback`,
      `https://elsewhere.example/cds-services/${id}`,
    ])
      expect(await status({ audience }), audience).toBe(401);
  });

  it('R3 refuses a signature that names more than one receiver', async () => {
    const right = `${ADDRESS}/cds-services/${id}`;
    expect(await status({ audience: [right] })).toBe(200);
    expect(await status({ audience: [right, `${ADDRESS}/cds-services/recorded-allergy`] })).toBe(
      401,
    );
    expect(await status({ audience: ['https://elsewhere.example', right] })).toBe(401);
  });

  it('R3 refuses one that is over, also by a second', async () => {
    expect(await status({ issued: -61, ends: -1 })).toBe(401);
    expect(await status({ issued: -60, ends: 0 })).toBe(401);
  });

  it('R3 refuses other algorithms, whatever the signature says about itself', async () => {
    const small = await generateKeyPair('ES256');
    const keys = [
      publicKey,
      { ...(await exportJWK(small.publicKey)), kid: 'small' },
      { kty: 'oct', k: 'c2hhcmVkLXNlY3JldC1zaGFyZWQtc2VjcmV0LXNoYXJlZC1zZWNyZXQ', kid: 'shared' },
    ];
    const s = service({ senders: [{ name: SENDER, keys }] });
    const es256 = await signature(id, {
      key: small.privateKey,
      header: { alg: 'ES256', kid: 'small' },
    });
    expect((await send(s, `Bearer ${es256}`)).status).toBe(401);
    const shared = new TextEncoder().encode('shared-secret-shared-secret-shared-secret');
    const hs = await signature(id, { key: shared, header: { alg: 'HS256', kid: 'shared' } });
    expect((await send(s, `Bearer ${hs}`)).status).toBe(401);
    const part = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url');
    const claims = (await signature(id)).split('.')[1] ?? '';
    expect((await send(s, `Bearer ${part({ alg: 'none' })}.${claims}.`)).status).toBe(401);
  });

  it('R3 needs a key number, a number for the request and an end', async () => {
    expect(await status({ header: { kid: undefined } })).toBe(401);
    expect(await status({ jti: '' })).toBe(401);
    expect(await status({ jti: 'x'.repeat(201) })).toBe(401);

    // Signed by the right key, with one of the three left out.
    const second = Math.floor(NOW.getTime() / 1000);
    const all = { exp: second + 60, iat: second, jti: 'only-once' };
    const signed = (claims: object) =>
      new SignJWT({ ...claims })
        .setProtectedHeader({ alg: 'ES384', kid: 'one' })
        .setIssuer(SENDER)
        .setAudience(`${ADDRESS}/cds-services/${id}`)
        .sign(pair.privateKey);
    expect((await send(service(), `Bearer ${await signed(all)}`)).status).toBe(200);
    for (const missing of ['exp', 'iat', 'jti']) {
      const token = await signed({ ...all, [missing]: undefined });
      expect((await send(service(), `Bearer ${token}`)).status, missing).toBe(401);
    }
  });

  it('R4 refuses the same number twice until it ends, and not another sender’s', async () => {
    let now = NOW;
    const s = service({ now: () => now });
    const token = `Bearer ${await signature(id, { jti: 'once' })}`;
    expect((await send(s, token)).status).toBe(200);
    expect((await send(s, token)).status).toBe(401);
    const again = `Bearer ${await signature(id, { jti: 'once', ends: 90 })}`;
    expect((await send(s, again)).status).toBe(401);
    // Two senders don’t know each other’s numbers, so one can’t use up a number of the other.
    const second = 'https://second.example';
    const both = service({
      senders: [SENDER, second].map((name) => ({ name, keys: [publicKey] })),
    });
    for (const issuer of [SENDER, second]) {
      const same = `Bearer ${await signature(id, { jti: 'once', issuer })}`;
      expect((await send(both, same)).status, issuer).toBe(200);
    }
    now = new Date(NOW.getTime() + 61_000);
    const later = `Bearer ${await signature(id, { jti: 'once', now })}`;
    expect((await send(s, later)).status).toBe(200);
  });

  it('R4 lets only one of two copies through that arrive together', async () => {
    const s = service();
    const token = `Bearer ${await signature(id)}`;
    const both = await Promise.all([send(s, token), send(s, token)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('R5 refuses a signature that lasts longer than five minutes', async () => {
    expect(await status({ ends: 300 })).toBe(200);
    expect(await status({ ends: 301 })).toBe(401);
    expect(await status({ issued: -200, ends: 101 })).toBe(401);
    // Made “next year”, so that each part looks short.
    expect(await status({ issued: 31_000_000, ends: 31_000_060 })).toBe(401);
    expect(await status({ issued: 6, ends: 306 })).toBe(401);
  });

  it('R5 accepts a clock that is up to five seconds ahead, as a rounded second is', async () => {
    expect(await status({ issued: 1, ends: 301 })).toBe(200);
    expect(await status({ issued: 5, ends: 305 })).toBe(200);
  });

  it('R5 refuses a signature from the future, however short it lasts', async () => {
    expect(await status({ issued: 5, ends: 60 })).toBe(200);
    expect(await status({ issued: 6, ends: 60 })).toBe(401);
    expect(await status({ issued: 200, ends: 260 })).toBe(401);
    expect(await status({ issued: 2_300_000_000, ends: 60 })).toBe(401);
  });

  it('R5 refuses a start or an end that isn’t a number', async () => {
    const second = Math.floor(NOW.getTime() / 1000);
    const signed = (claims: object) =>
      new SignJWT({ jti: crypto.randomUUID(), exp: second + 60, iat: second, ...claims })
        .setProtectedHeader({ alg: 'ES384', kid: 'one' })
        .setIssuer(SENDER)
        .setAudience(`${ADDRESS}/cds-services/${id}`)
        .sign(pair.privateKey);
    expect((await send(service(), `Bearer ${await signed({})}`)).status).toBe(200);
    for (const claims of [{ iat: 'now' }, { iat: `${second}` }, { iat: [] }, { exp: 'later' }])
      expect(
        (await send(service(), `Bearer ${await signed(claims)}`)).status,
        JSON.stringify(claims),
      ).toBe(401);
  });

  it('R27 takes keys from its settings, never from an address in the signature', async () => {
    const jwk = { ...(await exportJWK(stranger.publicKey)), kid: 'one' };
    let visits = 0;
    const thief = createServer((_, response) => {
      visits += 1;
      response.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((ready) => thief.listen(0, '127.0.0.1', ready));
    const at = thief.address();
    const jku = `http://127.0.0.1:${typeof at === 'object' ? (at?.port ?? 0) : 0}/keys`;
    try {
      expect(await status({ key: stranger.privateKey, header: { jku } })).toBe(401);
      expect(await status({ key: stranger.privateKey, header: { jku, jwk } })).toBe(401);
      expect(visits).toBe(0);
    } finally {
      thief.close();
    }
  });
});
