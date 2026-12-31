import { PATIENTS } from './data/patients';
import { RecordSystem } from './record-system';
import { openTab } from './tab';

/** Three answers a screen has to tell apart: not there yet, there, and never coming. */
export type Loaded<T> =
  | { readonly is: 'loading' }
  | { readonly is: 'ready'; readonly value: T }
  | { readonly is: 'failed' };

/** Runs once for the whole page, however often a screen asks for it. */
function once<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => (made ??= make());
}

/** The first chart shows a card, so the first press of a visitor leads somewhere. */
export const start = once(async (): Promise<RecordSystem> => {
  const { client, send } = await openTab();
  return new RecordSystem(client, send, PATIENTS, PATIENTS[0]?.id ?? '');
});
