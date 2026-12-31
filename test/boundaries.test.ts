// @vitest-environment node
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as inNode from '../service/node';
import * as inThePage from '../src/tab';
import { EXAMPLES, post, service } from './helpers';

/** Reads the code itself. The shared lint settings can’t hold these rules, so this test does. */
const root = path.join(import.meta.dirname, '..');
const read = (folder: string) =>
  fs
    .readdirSync(path.join(root, folder), { recursive: true, encoding: 'utf8' })
    .map((f) => `${folder}/${f.replaceAll('\\', '/')}`)
    .filter((f) => /\.tsx?$/.test(f) && !f.startsWith('src/system/'))
    .map((file) => ({ file, text: fs.readFileSync(path.join(root, file), 'utf8') }));
const importsOf = (text: string) =>
  [...text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1] ?? '');

const side = read('service');
const simulator = read('src');

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the line between the service and the simulator', () => {
  it('finds the files it is about', () => {
    expect(side.length).toBeGreaterThanOrEqual(10);
    expect(simulator.length).toBeGreaterThanOrEqual(8);
  });

  it('service/ never imports from src/', () => {
    for (const { file, text } of side)
      for (const from of importsOf(text)) {
        if (!from.startsWith('.')) continue;
        const target = path.posix.join(path.posix.dirname(file), from);
        expect(target.startsWith('service/'), `${file} imports ${from}`).toBe(true);
      }
  });

  it('only service/node.ts needs Node, and only four packages are used', () => {
    const outside = side.flatMap(({ file, text }) =>
      importsOf(text)
        .filter((i) => !i.startsWith('.'))
        .map((i) => `${file} ${i}`),
    );
    expect(outside.sort()).toEqual([
      'service/node.ts node:http',
      'service/node.ts node:http',
      'service/sender.ts jose',
      'service/sender.ts jose',
      'service/shape.ts zod',
    ]);
  });

  it('R21 there is one request handler, and the page and the server both use it', () => {
    const makers = [...side, ...simulator].filter((f) => /function createService\b/.test(f.text));
    expect(makers.map((f) => f.file)).toEqual(['service/handler.ts']);
    const users = [...side, ...simulator].filter((f) => /\bcreateService\(\{/.test(f.text));
    expect(users.map((f) => f.file).sort()).toEqual(['service/node.ts', 'src/tab.ts']);
    expect(inNode.startService).toBeTypeOf('function');
    expect(inThePage.openTab).toBeTypeOf('function');
  });
});

describe('R9 the service never calls out', () => {
  it('has no code that could', () => {
    for (const { file, text } of side)
      expect(text, file).not.toMatch(
        /\bfetch\b|XMLHttpRequest|WebSocket|EventSource|sendBeacon|createRemoteJWKSet|\bimport\(|http\.request|createConnection/,
      );
  });

  it('opens no connection, whatever addresses a request contains', async () => {
    const calls = vi.fn(() => {
      throw new Error('nobody may call');
    });
    vi.stubGlobal('fetch', calls);
    vi.spyOn(net.Socket.prototype, 'connect').mockImplementation(calls);
    const s = service();
    for (const x of EXAMPLES) {
      const planted = {
        ...x.full(),
        fhirServer: 'http://127.0.0.1:9/r4',
        fhirAuthorization: { access_token: 'x', token_type: 'Bearer', subject: 'x' },
      };
      expect((await post(s, x.id, planted)).status).toBe(200);
      expect((await post(s, x.id, { ...planted, prefetch: {} })).status).toBe(412);
    }
    expect(calls).not.toHaveBeenCalled();
  });
});
