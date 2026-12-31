import { exportJWK, generateKeyPair } from 'jose';
import { createService } from '../service/handler';
import type { CardService } from '../service/handler';
import { Client } from './client';
import type { Send } from './client';

/** Both sides in one browser tab. The address leads nowhere, and no request leaves the page. */
const ADDRESS = 'https://card-service.example';
const NAME = 'https://record-system.example';
const KEY_ID = 'made-in-this-tab';

export interface Tab {
  readonly client: Client;
  readonly send: Send;
  readonly service: CardService;
}

/** The record system makes its key pair new for each tab. The service gets the public half as a setting. */
export async function openTab(log: (line: string) => void = () => undefined): Promise<Tab> {
  const { publicKey, privateKey } = await generateKeyPair('ES384');
  const keys = [{ ...(await exportJWK(publicKey)), kid: KEY_ID }];
  const newest: string[] = [];
  const service = createService({
    address: ADDRESS,
    senders: [{ name: NAME, keys }],
    pages: [],
    log: (line) => {
      log(line);
      newest.unshift(line);
      // The strip shows the newest line of each service. Older ones would only pile up.
      newest.length = Math.min(newest.length, 20);
    },
  });
  const client = await Client.open(
    {
      address: ADDRESS,
      name: NAME,
      key: privateKey,
      keyId: KEY_ID,
      lineFor: (id) => newest.find((l) => l.includes(` service=${id} `)),
    },
    service.answer,
  );
  return { client, send: service.answer, service };
}
