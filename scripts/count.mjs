// node scripts/count.mjs   sends the 200 made-up orders through the service, and writes src/data/figures.ts
// The page shows these numbers at once. Counting on each visit took eleven seconds in a browser slowed down four times.
// test/clinic.test.ts counts again on every push, and fails when a number here isn’t right anymore.
import fs from 'node:fs';
import path from 'node:path';
import { format } from 'prettier';
import { runnerImport } from 'vite';

const root = path.join(import.meta.dirname, '..');
const { module } = await runnerImport(path.join(root, 'src/count.ts'), {
  root,
  configFile: false,
  logLevel: 'error',
});
const figures = await module.countMadeUpOrders();
const text = `import type { Figures } from '../count';

/** Made by scripts/count.mjs. What the service said about the 200 made-up orders. */
export const FIGURES: Figures = ${JSON.stringify(figures)};`;
const settings = JSON.parse(fs.readFileSync(path.join(root, '.prettierrc.json'), 'utf8'));
fs.writeFileSync(
  path.join(root, 'src/data/figures.ts'),
  await format(text, { ...settings, parser: 'typescript' }),
);
console.log(`${figures.orders} orders, ${figures.cards} cards, ${figures.for100} for 100 orders`);
