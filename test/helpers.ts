import { SignJWT, exportJWK, generateKeyPair } from 'jose';
import { RXNORM } from '../service/ingredients';
import { createService } from '../service/handler';
import type { Settings } from '../service/handler';
import { findRule } from '../service/rules';
import { readRequest } from '../service/shape';

/** A made-up record system with a key that is new for each test run. */
export const ADDRESS = 'https://cards.example';
export const SENDER = 'https://records.example';
export const NOW = new Date('2026-12-31T10:00:00Z');

export const pair = await generateKeyPair('ES384');
export const publicKey = { ...(await exportJWK(pair.publicKey)), kid: 'one' };

export interface Signing {
  issuer?: string;
  audience?: string | string[];
  /** Seconds from now. */
  issued?: number;
  ends?: number;
  jti?: string;
  header?: Record<string, unknown>;
  key?: CryptoKey | Uint8Array;
  now?: Date;
}
export function signature(service: string, change: Signing = {}): Promise<string> {
  const second = Math.floor((change.now ?? NOW).getTime() / 1000);
  return new SignJWT()
    .setProtectedHeader({ alg: 'ES384', typ: 'JWT', kid: 'one', ...change.header })
    .setIssuer(change.issuer ?? SENDER)
    .setAudience(change.audience ?? `${ADDRESS}/cds-services/${service}`)
    .setIssuedAt(second + (change.issued ?? 0))
    .setExpirationTime(second + (change.ends ?? 60))
    .setJti(change.jti ?? crypto.randomUUID())
    .sign(change.key ?? pair.privateKey);
}

/** A service with its clock on New Year’s Eve, and the lines it wrote. */
export function service(change: Partial<Settings> = {}) {
  const lines: string[] = [];
  const running = createService({
    address: ADDRESS,
    senders: [{ name: SENDER, keys: [publicKey] }],
    pages: ['https://page.example'],
    log: (l) => lines.push(l),
    now: () => NOW,
    ...change,
  });
  return { ...running, lines };
}

export async function post(
  to: { answer: (r: Request) => Promise<Response> },
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  return to.answer(
    new Request(`${ADDRESS}/cds-services/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${await signature(path)}`, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

/* Records in the shape of FHIR R4. */
export const P = 'patient-1';
const subject = { reference: `Patient/${P}` };
export const product = (code: string, text = `Product ${code}`) => ({
  coding: [{ system: RXNORM, code }],
  text,
});
export const medicine = (concept: object, change: object = {}) => ({
  resourceType: 'MedicationRequest',
  id: `m-${Math.random().toString(36).slice(2)}`,
  status: 'active',
  intent: 'order',
  subject,
  authoredOn: '2026-03-12',
  medicationCodeableConcept: concept,
  ...change,
});
export const order = (concept: object, change: object = {}) =>
  medicine(concept, { id: 'order-1', status: 'draft', authoredOn: undefined, ...change });

const status = (kind: string, code: string) => ({
  coding: [{ system: `http://terminology.hl7.org/CodeSystem/allergyintolerance-${kind}`, code }],
});
export const allergy = (code: object, verification = 'confirmed', change: object = {}) => ({
  resourceType: 'AllergyIntolerance',
  id: 'allergy-1',
  type: 'allergy',
  clinicalStatus: status('clinical', 'active'),
  verificationStatus: status('verification', verification),
  code,
  patient: subject,
  ...change,
});
export const clinical = (code: string) => status('clinical', code);
export const kidney = (state: string, on: string | undefined, change: object = {}) => ({
  resourceType: 'Observation',
  status: state,
  code: { coding: [{ system: 'http://loinc.org', code: '2160-0' }] },
  subject,
  effectiveDateTime: on,
  ...change,
});

export const list = (...records: object[]) => ({
  resourceType: 'Bundle',
  type: 'collection',
  entry: records.map((resource) => ({ resource })),
});
export const signing = (orders: object[], prefetch: object, change: object = {}) => ({
  hook: 'order-sign',
  hookInstance: crypto.randomUUID(),
  context: { userId: 'Practitioner/1', patientId: P, draftOrders: list(...orders) },
  prefetch,
  ...change,
});
export const viewing = (prefetch: object) => ({
  hook: 'patient-view',
  hookInstance: crypto.randomUUID(),
  context: { userId: 'Practitioner/1', patientId: P },
  prefetch,
});

/** Runs one rule the way the service does: first the shape, then the rule. */
export function advice(id: string, body: unknown) {
  const rule = findRule(id);
  if (!rule) throw new Error(`no rule ${id}`);
  const read = readRequest(rule, body);
  if (read.is === 'refused') throw new Error(read.why);
  return rule.decide(read.value);
}

/** One example of a right request for each service, with a card, and with nothing on file. */
export const EXAMPLES = [
  {
    id: 'same-medicine-twice',
    key: 'medicines',
    full: () =>
      signing([order(product('860975'))], { medicines: list(medicine(product('861007'))) }),
    empty: () => signing([order(product('860975'))], { medicines: null }),
    bare: () => signing([order(product('860975'))], {}),
  },
  {
    id: 'recorded-allergy',
    key: 'allergies',
    full: () => signing([order(product('308191'))], { allergies: list(allergy(product('723'))) }),
    empty: () => signing([order(product('308191'))], { allergies: null }),
    bare: () => signing([order(product('308191'))], {}),
  },
  {
    id: 'newer-result-not-final',
    key: 'kidneyTests',
    full: () =>
      viewing({
        kidneyTests: list(kidney('final', '2026-10-05'), kidney('preliminary', '2026-12-29')),
      }),
    empty: () => viewing({ kidneyTests: null }),
    bare: () => viewing({}),
  },
] as const;
