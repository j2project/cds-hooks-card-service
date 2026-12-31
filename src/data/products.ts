import type { Product } from './types';

const rxnorm = (name: string, code: string, display: string): Product => ({
  name,
  code: { system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code, display },
});

/** The record system’s own list. The service never sees it, only the codes and names that come with an order. */
export const PRODUCTS: Readonly<Record<string, Product>> = {
  'metformin-500': rxnorm(
    'Metformin 500 mg, tablet',
    '861007',
    'metformin hydrochloride 500 MG Oral Tablet',
  ),
  'metformin-er-500': rxnorm(
    'Metformin ER 500 mg, 24-hour tablet',
    '860975',
    '24 HR metformin hydrochloride 500 MG Extended Release Oral Tablet',
  ),
  'lisinopril-10': rxnorm('Lisinopril 10 mg, tablet', '314076', 'lisinopril 10 MG Oral Tablet'),
  'lisinopril-hctz': rxnorm(
    'Lisinopril 10 mg with hydrochlorothiazide 12.5 mg, tablet',
    '197885',
    'hydrochlorothiazide 12.5 MG / lisinopril 10 MG Oral Tablet',
  ),
  'atorvastatin-20': rxnorm(
    'Atorvastatin 20 mg, tablet',
    '617310',
    'atorvastatin 20 MG Oral Tablet',
  ),
  'amlodipine-5': rxnorm('Amlodipine 5 mg, tablet', '197361', 'amlodipine 5 MG Oral Tablet'),
  'amoxicillin-500': rxnorm(
    'Amoxicillin 500 mg, capsule',
    '308191',
    'amoxicillin 500 MG Oral Capsule',
  ),
  'amoxicillin-clavulanate': rxnorm(
    'Amoxicillin 875 mg with clavulanate 125 mg, tablet',
    '562508',
    'amoxicillin 875 MG / clavulanate 125 MG Oral Tablet',
  ),
  'ibuprofen-600': rxnorm('Ibuprofen 600 mg, tablet', '197806', 'ibuprofen 600 MG Oral Tablet'),
  'acetaminophen-325': rxnorm(
    'Acetaminophen 325 mg, tablet',
    '313782',
    'acetaminophen 325 MG Oral Tablet',
  ),
  // A real code that the ingredient table of the service doesn’t have.
  'cetirizine-10': rxnorm(
    'Cetirizine 10 mg, tablet',
    '1014678',
    'cetirizine hydrochloride 10 MG Oral Tablet',
  ),
  // Written down in words, the way things from home often are.
  'sleep-drops': { name: 'Valerian drops, brought from home', code: null },
};
