// @vitest-environment node
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createConnection } from 'node:net';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { LIMITS, startService } from '../service/node';
import type { RunningService } from '../service/node';
import { Client } from '../src/client';
import type { Exchange } from '../src/client';
import { PATIENTS } from '../src/data/patients';
import { EXAMPLES, SENDER, pair, publicKey, signature } from './helpers';

/** The service over real HTTP, on this computer only. */
let running: RunningService | undefined;
const lines: string[] = [];
async function start(limits = LIMITS): Promise<RunningService> {
  lines.length = 0;
  running = await startService(
    {
      senders: [{ name: SENDER, keys: [publicKey] }],
      pages: ['https://page.example'],
      log: (l) => lines.push(l),
    },
    { limits },
  );
  return running;
}
afterEach(async () => {
  await running?.stop();
  running = undefined;
});

const ask = async (address: string, id: string, body: string, headers = {}) =>
  fetch(`${address}/cds-services/${id}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${await signature(id, { audience: `${address}/cds-services/${id}`, now: new Date() })}`,
      ...headers,
    },
    body,
  });

/** Everything that comes back on a plain connection until it closes. */
async function raw(address: string, write: (s: ReturnType<typeof createConnection>) => void) {
  const socket = createConnection(Number(new URL(address).port), '127.0.0.1');
  let text = '';
  socket.on('data', (d) => (text += d.toString()));
  socket.on('error', () => undefined);
  await once(socket, 'connect');
  write(socket);
  await once(socket, 'close');
  return text;
}

describe('over HTTP', () => {
  it('R1 R24 lists the services, with headers that a listed page may read', async () => {
    const { address } = await start();
    const response = await fetch(`${address}/cds-services`, {
      headers: { origin: 'https://page.example' },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(response.headers.get('access-control-allow-origin')).toBe('https://page.example');
    expect(await response.json()).toHaveProperty('services');
  });

  it('gives the right answer codes: 200, 400, 401, 404, 405 and 412', async () => {
    const { address } = await start();
    const [{ id, full, bare }] = EXAMPLES;
    expect((await ask(address, id, JSON.stringify(full()))).status).toBe(200);
    expect((await ask(address, id, '{')).status).toBe(400);
    expect((await ask(address, id, '{}', { authorization: '' })).status).toBe(401);
    expect((await ask(address, id, JSON.stringify(bare()))).status).toBe(412);
    expect((await fetch(`${address}/`)).status).toBe(404);
    expect((await fetch(`${address}/cds-services/${id}`)).status).toBe(405);
    expect(lines).toHaveLength(6);
  });

  it('R4 refuses a request that is sent again', async () => {
    const { address } = await start();
    const [{ id, full }] = EXAMPLES;
    const token = await signature(id, {
      audience: `${address}/cds-services/${id}`,
      now: new Date(),
    });
    const send = () =>
      ask(address, id, JSON.stringify(full()), { authorization: `Bearer ${token}` });
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(401);
  });

  it('R22 refuses more than 1 MB, whether or not the request says how much is coming', async () => {
    expect(LIMITS).toEqual({ bytes: 1_000_000, ms: 5_000 });
    const { address } = await start();
    const [{ id }] = EXAMPLES;
    const response = await ask(address, id, ' '.repeat(LIMITS.bytes + 1));
    expect(response.status).toBe(413);
    // In pieces, without a length.
    const text = await raw(address, (s) => {
      s.write(
        `POST /cds-services/${id} HTTP/1.1\r\nHost: x\r\nConnection: close\r\nTransfer-Encoding: chunked\r\n\r\n`,
      );
      const piece = 'x'.repeat(100_000);
      for (let i = 0; i < 11; i++) s.write(`${piece.length.toString(16)}\r\n${piece}\r\n`);
      s.write('0\r\n\r\n');
    });
    expect(text).toMatch(/^HTTP\/1\.1 413 /);
    expect(lines.filter((l) => l.endsWith('status=413'))).toHaveLength(2);
    // Just under it, the request is read, and refused for another reason.
    expect((await ask(address, id, ' '.repeat(LIMITS.bytes))).status).toBe(400);
  });

  it('R22 gives up on a request that arrives too slowly, in its head or in its body', async () => {
    const { address } = await start({ ...LIMITS, ms: 200 });
    const head = await raw(address, (s) => s.write('POST /cds-services/x HTTP/1.1\r\nHost: x\r\n'));
    expect(head).toMatch(/^HTTP\/1\.1 408 /);
    const body = await raw(address, (s) =>
      s.write('POST /cds-services/x HTTP/1.1\r\nHost: x\r\nContent-Length: 100\r\n\r\n{"hook":'),
    );
    expect(body).toMatch(/^HTTP\/1\.1 408 /);
    expect(lines.filter((l) => l.endsWith('status=408'))).toHaveLength(2);
    // The service is still there for others.
    expect((await fetch(`${address}/cds-services`)).status).toBe(200);
  });

  it('refuses an address that names another computer, and something that isn’t HTTP', async () => {
    const { address } = await start();
    const far = await raw(address, (s) =>
      s.write('GET //elsewhere.example/cds-services HTTP/1.1\r\nHost: x\r\n\r\n'),
    );
    expect(far).toMatch(/^HTTP\/1\.1 400 /);
    expect(await raw(address, (s) => s.write('hello\r\n\r\n'))).toMatch(/^HTTP\/1\.1 400 /);
  });

  it('answers the simulator’s own client: the list, a card, and feedback that counts', async () => {
    const { address, counts } = await start();
    const send = (r: Request) => fetch(r);
    const client = await Client.open(
      { address, name: SENDER, key: pair.privateKey, keyId: 'one' },
      send,
    );
    const [chart] = PATIENTS;
    const [service] = client.for('order-sign');
    if (!chart || !service) throw new Error('nothing to ask');
    const seen: Exchange[] = [];
    const order = { id: 'order-1', product: 'metformin-er-500' };
    const check = await client.askOne(
      service,
      { hook: 'order-sign', chart, order },
      crypto.randomUUID(),
      send,
      (e) => seen.push(e),
    );
    const card = check.is === 'answered' ? check.cards[0] : undefined;
    expect(card?.summary).toContain('Metformin is already on the active list');
    expect(seen.map((e) => e.came.is)).toEqual(['nothing', 'answer']);
    const reason = card?.overrideReasons?.[0] ?? null;
    const at = new Date().toISOString();
    const report = { card: card?.uuid ?? '', at, outcome: 'overridden', reason } as const;
    expect(await client.report(service.id, [report], send)).toBe(true);
    expect(counts()[service.id]).toMatchObject({
      asked: 1,
      overridden: 1,
      reasons: { 'changing-dose': 1 },
    });
  });
});

describe('a request that is too big', () => {
  it('R22 may be sent to its end, so the answer is never lost on the way', async () => {
    const { address } = await start();
    const text = await raw(address, (socket) => {
      const path = '/cds-services/same-medicine-twice';
      socket.write(`POST ${path} HTTP/1.1\r\nHost: x\r\nContent-Length: 2000000\r\n\r\n`);
      socket.once('data', () => {
        socket.write('x'.repeat(2_000_000));
        socket.write('GET /cds-services HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
      });
    });
    expect(text).toMatch(/^HTTP\/1\.1 413 /);
    expect(text).toContain('HTTP/1.1 200 OK');
  });

  it('R22 has five seconds for that too, and stands in the log once', async () => {
    const { address } = await start({ bytes: 10, ms: 300 });
    const text = await raw(address, (socket) => {
      socket.write('POST /cds-services/x HTTP/1.1\r\nHost: x\r\nContent-Length: 11\r\n\r\nabc');
    });
    expect(text.match(/HTTP\/1\.1 \d+/g)).toEqual(['HTTP/1.1 413']);
    expect(lines).toHaveLength(1);
  });
});

describe('npm run serve', () => {
  it('R21 starts the same service, and shows one signed request and its card', async () => {
    const { stdout } = await promisify(execFile)(process.execPath, ['scripts/serve.mjs', '--once']);
    expect(stdout).toContain('service=same-medicine-twice cards=1');
    expect(stdout).toContain('Metformin is already on the active list');
  }, 30_000);
});
