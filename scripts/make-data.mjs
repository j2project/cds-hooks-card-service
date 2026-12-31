// node scripts/make-data.mjs           writes src/data/patients.ts and src/data/orders.ts
// node scripts/make-data.mjs --check   says whether both are still exactly what this script makes
// Everybody in here is made up. The charts are thought out by hand, so that each one shows something.
// The dice, with a fixed seed, choose the dates, the test values and the 200 orders.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { format } from 'prettier';

export const SEED = 20261231;

/** A small, well-known generator (mulberry32). The same seed gives the same numbers everywhere. */
function dice(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const roll = dice(SEED);
const from = (low, high) => low + Math.floor(roll() * (high - low + 1));
const two = (n) => String(n).padStart(2, '0');
const day = (year, firstMonth, lastMonth) =>
  `${year}-${two(from(firstMonth, lastMonth))}-${two(from(1, 28))}`;
/** Picks a name. Each one is there as often as its number says. */
const pick = (weights) => {
  const bag = Object.entries(weights).flatMap(([name, n]) => Array(n).fill(name));
  return bag[from(0, bag.length - 1)];
};

const RXNORM = 'http://www.nlm.nih.gov/research/umls/rxnorm';
const SNOMED = 'http://snomed.info/sct';
const allergy = (name, system, code, display, verification) => ({
  name,
  code: { system, code, display },
  verification,
});

const CHARTS = [
  {
    // The order has another code than the active medicine, and the same ingredient.
    id: 'adaeze-n',
    name: 'Adaeze N.',
    age: [58, 66],
    medicines: ['metformin-500', 'atorvastatin-20'],
    allergies: [],
    tests: ['final', 'final'],
    offers: ['metformin-er-500', 'acetaminophen-325', 'cetirizine-10'],
  },
  {
    // An allergy to the ingredient itself.
    id: 'tomas-r',
    name: 'Tomas R.',
    age: [40, 55],
    medicines: ['amlodipine-5'],
    allergies: [allergy('Amoxicillin', RXNORM, '723', 'amoxicillin', 'confirmed')],
    tests: ['final'],
    offers: ['amoxicillin-500', 'amoxicillin-clavulanate', 'ibuprofen-600'],
  },
  {
    // “None known” is an answer. The newest kidney test isn’t final. The active tablet holds two ingredients.
    id: 'hana-k',
    name: 'Hana K.',
    age: [67, 78],
    medicines: ['lisinopril-hctz'],
    allergies: [
      allergy('No known allergies', SNOMED, '716186003', 'No known allergy', 'confirmed'),
    ],
    tests: ['final', 'preliminary'],
    offers: ['lisinopril-10', 'acetaminophen-325', 'atorvastatin-20'],
  },
  {
    // An allergy to a whole group. The table knows ingredients only, so it has to say that it can’t tell.
    id: 'walter-b',
    name: 'Walter B.',
    age: [70, 84],
    medicines: ['metformin-500'],
    allergies: [allergy('Penicillin', SNOMED, '91936005', 'Allergy to penicillin', 'confirmed')],
    tests: ['final'],
    offers: ['amoxicillin-500', 'metformin-er-500'],
  },
  {
    // Nothing on file. The record system sends null, and both checks can answer.
    id: 'noor-s',
    name: 'Noor S.',
    age: [24, 36],
    medicines: [],
    allergies: [],
    tests: [],
    offers: ['amoxicillin-500', 'ibuprofen-600'],
  },
  {
    // An allergy that was ruled out, and something from home without a code.
    id: 'elif-d',
    name: 'Elif D.',
    age: [38, 52],
    medicines: ['sleep-drops'],
    allergies: [allergy('Ibuprofen', RXNORM, '5640', 'ibuprofen', 'refuted')],
    tests: ['final'],
    offers: ['ibuprofen-600', 'lisinopril-10'],
  },
];

const patients = CHARTS.map(({ age: [youngest, oldest], ...chart }) => ({
  id: chart.id,
  name: chart.name,
  born: day(2026 - from(youngest, oldest), 1, 12),
  medicines: chart.medicines.map((product, i) => ({
    id: `${chart.id}-medicine-${i + 1}`,
    product,
    ordered: day(2026, 1, 10),
  })),
  allergies: chart.allergies.map((a, i) => ({ id: `${chart.id}-allergy-${i + 1}`, ...a })),
  // One each half year, and the one that isn’t final two days ago.
  tests: chart.tests.map((status, i) => ({
    id: `${chart.id}-test-${i + 1}`,
    on: status === 'preliminary' ? '2026-12-29' : day(2026, 1 + i * 6, 4 + i * 6),
    value: from(status === 'preliminary' ? 13 : 7, status === 'preliminary' ? 16 : 11) / 10,
    status,
  })),
  offers: chart.offers,
}));

const WHO = { 'adaeze-n': 6, 'tomas-r': 4, 'hana-k': 5, 'walter-b': 1, 'noor-s': 6, 'elif-d': 1 };
const WHAT = {
  'metformin-500': 2,
  'metformin-er-500': 1,
  'lisinopril-10': 2,
  'lisinopril-hctz': 1,
  'atorvastatin-20': 3,
  'amlodipine-5': 3,
  'amoxicillin-500': 3,
  'amoxicillin-clavulanate': 1,
  'ibuprofen-600': 4,
  'acetaminophen-325': 6,
  'cetirizine-10': 1,
};
const orders = Array.from({ length: 200 }, (_, i) => {
  const patient = pick(WHO);
  // Now and then it’s the order that the chart was thought out for. So the count has something of each kind.
  const chart = CHARTS.find((c) => c.id === patient);
  const product = from(1, 100) <= 12 ? chart.offers[0] : pick(WHAT);
  return [`order-${String(i + 1).padStart(3, '0')}`, patient, product, from(0, 99)];
});

const root = path.join(import.meta.dirname, '..');
const settings = JSON.parse(fs.readFileSync(path.join(root, '.prettierrc.json'), 'utf8'));
const head = `/** Made by scripts/make-data.mjs with the seed ${SEED}. Everybody and everything in here is made up. */\n`;
const files = {
  'src/data/patients.ts': `import type { Chart } from './types';\n\n${head}export const PATIENTS: readonly Chart[] = ${JSON.stringify(patients)};`,
  'src/data/orders.ts': `import type { CountedOrder } from './types';\n\n${head}export const ORDERS: readonly CountedOrder[] = ${JSON.stringify(orders)};`,
};

let changed = 0;
for (const [name, text] of Object.entries(files)) {
  const made = await format(text, { ...settings, parser: 'typescript' });
  const file = path.join(root, name);
  if (process.argv.includes('--check')) {
    const same = fs.existsSync(file) && fs.readFileSync(file, 'utf8') === made;
    if (!same) changed += 1;
    console.log(`${same ? 'the same' : 'CHANGED'} ${name}`);
  } else {
    fs.writeFileSync(file, made);
    console.log(`written ${name}`);
  }
}
process.exitCode = changed > 0 ? 1 : 0;
