/**
 * What a product is made of. The rules compare ingredients, because two products can hold the same one.
 * Each line was looked up in RxNorm on the day below. What couldn’t be read there isn’t here.
 */
export const RXNORM = 'http://www.nlm.nih.gov/research/umls/rxnorm';

export const SOURCE = {
  name: 'RxNorm, US National Library of Medicine',
  release: '2026-12-07',
  read: '2026-12-31',
  address: 'https://rxnav.nlm.nih.gov/REST/rxcui/{code}/related.json?tty=IN',
} as const;

/** Ingredients, with the names a card may use. A Map, so a code such as “constructor” finds nothing. */
const INGREDIENTS: ReadonlyMap<string, string> = new Map([
  ['161', 'acetaminophen'],
  ['723', 'amoxicillin'],
  ['5487', 'hydrochlorothiazide'],
  ['5640', 'ibuprofen'],
  ['6809', 'metformin'],
  ['17767', 'amlodipine'],
  ['29046', 'lisinopril'],
  ['48203', 'clavulanate'],
  ['83367', 'atorvastatin'],
]);

const PRODUCTS: ReadonlyMap<string, readonly string[]> = new Map([
  ['197361', ['17767']], // amlodipine 5 MG Oral Tablet
  ['197806', ['5640']], // ibuprofen 600 MG Oral Tablet
  ['197885', ['5487', '29046']], // hydrochlorothiazide 12.5 MG / lisinopril 10 MG Oral Tablet
  ['308191', ['723']], // amoxicillin 500 MG Oral Capsule
  ['313782', ['161']], // acetaminophen 325 MG Oral Tablet
  ['314076', ['29046']], // lisinopril 10 MG Oral Tablet
  ['562508', ['723', '48203']], // amoxicillin 875 MG / clavulanate 125 MG Oral Tablet
  ['617310', ['83367']], // atorvastatin 20 MG Oral Tablet
  ['860975', ['6809']], // 24 HR metformin hydrochloride 500 MG Extended Release Oral Tablet
  ['861007', ['6809']], // metformin hydrochloride 500 MG Oral Tablet
]);

/** The ingredient codes behind a product or an ingredient. Null means that the table doesn’t know the code. */
export const ingredientsOf = (code: string): readonly string[] | null =>
  PRODUCTS.get(code) ?? (INGREDIENTS.has(code) ? [code] : null);

export const ingredientName = (code: string): string => INGREDIENTS.get(code) ?? code;

/** For the test that every product leads to ingredients with a name. */
export const PRODUCT_CODES: readonly string[] = [...PRODUCTS.keys()];
