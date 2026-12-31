/**
 * Runs the service on this computer, with the same handler that the page uses.
 *
 *   npm run serve                 makes a key pair, sends itself one signed request, and stays open
 *   npm run serve -- --once       the same, and stops after that request
 *   npm run serve -- --port 3001 --sender sender.json --page https://records.example
 *
 * sender.json names one record system and its public keys: { "name": "https://records.example", "keys": [ … ] }.
 * --page is the address of a web page that may call the service from a browser.
 */
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { runnerImport } from 'vite';

const { values: options } = parseArgs({
  options: {
    port: { type: 'string', default: '3001' },
    sender: { type: 'string' },
    page: { type: 'string', multiple: true, default: [] },
    once: { type: 'boolean', default: false },
  },
});

const pair = options.sender ? null : await generateKeyPair('ES384');
const sender = pair
  ? {
      name: 'http://localhost/made-up-record-system',
      keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'made-now' }],
    }
  : JSON.parse(await readFile(options.sender, 'utf8'));

// Node can’t read imports without an ending. Vite can, and it’s here anyway.
const { module } = await runnerImport('./service/node.ts', {
  configFile: false,
  logLevel: 'error',
});
const service = await module.startService(
  { senders: [sender], pages: options.page, log: (line) => console.log(line) },
  { port: options.once ? 0 : Number(options.port) },
);
console.log(`The list of services: ${service.address}/cds-services`);

if (pair) {
  const url = `${service.address}/cds-services/same-medicine-twice`;
  const token = await new SignJWT()
    .setProtectedHeader({ alg: 'ES384', typ: 'JWT', kid: 'made-now' })
    .setIssuer(sender.name)
    .setAudience(url)
    .setIssuedAt()
    .setExpirationTime('1m')
    .setJti(randomUUID())
    .sign(pair.privateKey);
  const answer = await globalThis.fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(sample()),
  });
  console.log(`A signed request with a made-up order brought ${answer.status}:`);
  console.log(JSON.stringify(await answer.json(), null, 2));
}
if (options.once) await service.stop();
else console.log('Ctrl+C stops the service.');

/** Metformin is on the active list, and the new order is metformin with a longer effect. */
function sample() {
  const medicine = (id, status, code, text) => ({
    resource: {
      resourceType: 'MedicationRequest',
      id,
      status,
      intent: 'order',
      subject: { reference: 'Patient/made-up' },
      authoredOn: '2026-07-07',
      medicationCodeableConcept: {
        coding: [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code }],
        text,
      },
    },
  });
  const list = (entry) => ({ resourceType: 'Bundle', type: 'collection', entry: [entry] });
  return {
    hook: 'order-sign',
    hookInstance: randomUUID(),
    context: {
      userId: 'Practitioner/made-up',
      patientId: 'made-up',
      draftOrders: list(medicine('new', 'draft', '860975', 'Metformin ER 500 mg')),
    },
    prefetch: { medicines: list(medicine('old', 'active', '861007', 'Metformin 500 mg')) },
  };
}
