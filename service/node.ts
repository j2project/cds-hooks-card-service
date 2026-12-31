/** The only file that needs Node. It turns HTTP into a Request and back, and stops what is too big or too slow. */
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createService } from './handler';
import type { CardService, Settings } from './handler';
import { logLine } from './tally';

export interface Limits {
  readonly bytes: number;
  readonly ms: number;
}
export const LIMITS: Limits = { bytes: 1_000_000, ms: 5_000 };

export interface RunningService {
  readonly address: string;
  readonly counts: CardService['counts'];
  readonly stop: () => Promise<void>;
}

/** Null when it’s too big. */
async function bodyWithin(message: IncomingMessage, most: number): Promise<Uint8Array | null> {
  if (Number(message.headers['content-length'] ?? 0) > most) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  // The connection stays open after the limit, so the sender can still read the answer.
  for await (const part of message.iterator({ destroyOnReturn: false })) {
    if (!(part instanceof Uint8Array)) continue;
    size += part.byteLength;
    if (size > most) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

function headersOf(message: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(message.headers))
    for (const one of [value ?? []].flat()) headers.append(name, one);
  return headers;
}

export async function startService(
  settings: Omit<Settings, 'address'>,
  { port = 0, limits = LIMITS }: { port?: number; limits?: Limits } = {},
): Promise<RunningService> {
  // Node counts the time from the first byte to the last. It looks four times a second.
  const server = createServer({
    requestTimeout: limits.ms,
    headersTimeout: limits.ms,
    connectionsCheckingInterval: Math.min(250, limits.ms),
  });
  // This computer only. Nothing on the network can reach it.
  await new Promise<void>((ready, failed) => {
    server.once('error', failed);
    server.listen(port, '127.0.0.1', ready);
  });
  const at = server.address();
  const address = `http://127.0.0.1:${at !== null && typeof at === 'object' ? at.port : port}`;
  const service = createService({ ...settings, address });

  /** For a request that never gets as far as the handler. */
  const log = (status: number) =>
    settings.log(
      logLine({ at: settings.now?.() ?? new Date(), service: 'unknown', cards: 0, ms: 0, status }),
    );
  /** Connections with an answer already on its way, while the sender is still sending. */
  const answered = new WeakSet<object>();
  const refuse = (
    response: ServerResponse,
    status: number,
    message: string,
    rest?: IncomingMessage,
  ) => {
    log(status);
    const text = JSON.stringify({ message });
    response.writeHead(status, {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(text),
      ...(rest ? {} : { connection: 'close' }),
    });
    if (!rest) {
      response.end(text);
      return;
    }
    // Hanging up now could reach the sender before the answer does. So the rest is read and thrown away.
    const { socket } = rest;
    answered.add(socket);
    response.write(text);
    rest.once('end', () => {
      answered.delete(socket);
      response.end();
    });
    rest.resume();
  };

  async function handle(message: IncomingMessage, response: ServerResponse) {
    const path = message.url ?? '/';
    // “//elsewhere.example/…” would be read as another computer.
    if (!path.startsWith('/') || path.startsWith('//')) {
      refuse(response, 400, 'The address has the wrong form.');
      return;
    }
    const method = message.method ?? 'GET';
    const body = await bodyWithin(message, limits.bytes);
    if (body === null) {
      refuse(response, 413, 'The request is larger than this service reads.', message);
      return;
    }
    const result = await service.answer(
      new Request(`${address}${path}`, {
        method,
        headers: headersOf(message),
        ...(method === 'GET' || method === 'HEAD' ? {} : { body: Buffer.from(body) }),
      }),
    );
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  }

  server.on('request', (message, response) => {
    handle(message, response).catch(() => {
      // The sender hung up, ran out of time, or sent something that can’t become a request.
      if (!response.headersSent && response.socket?.writable)
        refuse(response, 400, 'The request couldn’t be read.');
    });
  });
  server.on('clientError', (error: NodeJS.ErrnoException, socket) => {
    if (!socket.writable || answered.has(socket)) {
      socket.destroy();
      return;
    }
    const late = error.code === 'ERR_HTTP_REQUEST_TIMEOUT';
    log(late ? 408 : 400);
    socket.end(
      `HTTP/1.1 ${late ? '408 Request Timeout' : '400 Bad Request'}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
    );
  });

  return {
    address,
    counts: service.counts,
    stop: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}
