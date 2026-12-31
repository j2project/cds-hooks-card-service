import type { Chart } from './types';

/** Made by scripts/make-data.mjs with the seed 20261231. Everybody and everything in here is made up. */
export const PATIENTS: readonly Chart[] = [
  {
    id: 'adaeze-n',
    name: 'Adaeze N.',
    born: '1965-06-05',
    medicines: [
      { id: 'adaeze-n-medicine-1', product: 'metformin-500', ordered: '2026-07-07' },
      { id: 'adaeze-n-medicine-2', product: 'atorvastatin-20', ordered: '2026-03-13' },
    ],
    allergies: [],
    tests: [
      { id: 'adaeze-n-test-1', on: '2026-03-02', value: 1.1, status: 'final' },
      { id: 'adaeze-n-test-2', on: '2026-10-10', value: 1.1, status: 'final' },
    ],
    offers: ['metformin-er-500', 'acetaminophen-325', 'cetirizine-10'],
  },
  {
    id: 'tomas-r',
    name: 'Tomas R.',
    born: '1984-10-19',
    medicines: [{ id: 'tomas-r-medicine-1', product: 'amlodipine-5', ordered: '2026-07-28' }],
    allergies: [
      {
        id: 'tomas-r-allergy-1',
        name: 'Amoxicillin',
        code: {
          system: 'http://www.nlm.nih.gov/research/umls/rxnorm',
          code: '723',
          display: 'amoxicillin',
        },
        verification: 'confirmed',
      },
    ],
    tests: [{ id: 'tomas-r-test-1', on: '2026-03-27', value: 0.8, status: 'final' }],
    offers: ['amoxicillin-500', 'amoxicillin-clavulanate', 'ibuprofen-600'],
  },
  {
    id: 'hana-k',
    name: 'Hana K.',
    born: '1959-06-17',
    medicines: [{ id: 'hana-k-medicine-1', product: 'lisinopril-hctz', ordered: '2026-03-18' }],
    allergies: [
      {
        id: 'hana-k-allergy-1',
        name: 'No known allergies',
        code: { system: 'http://snomed.info/sct', code: '716186003', display: 'No known allergy' },
        verification: 'confirmed',
      },
    ],
    tests: [
      { id: 'hana-k-test-1', on: '2026-03-02', value: 1, status: 'final' },
      { id: 'hana-k-test-2', on: '2026-12-29', value: 1.3, status: 'preliminary' },
    ],
    offers: ['lisinopril-10', 'acetaminophen-325', 'atorvastatin-20'],
  },
  {
    id: 'walter-b',
    name: 'Walter B.',
    born: '1955-11-12',
    medicines: [{ id: 'walter-b-medicine-1', product: 'metformin-500', ordered: '2026-10-12' }],
    allergies: [
      {
        id: 'walter-b-allergy-1',
        name: 'Penicillin',
        code: {
          system: 'http://snomed.info/sct',
          code: '91936005',
          display: 'Allergy to penicillin',
        },
        verification: 'confirmed',
      },
    ],
    tests: [{ id: 'walter-b-test-1', on: '2026-03-22', value: 0.8, status: 'final' }],
    offers: ['amoxicillin-500', 'metformin-er-500'],
  },
  {
    id: 'noor-s',
    name: 'Noor S.',
    born: '1994-04-20',
    medicines: [],
    allergies: [],
    tests: [],
    offers: ['amoxicillin-500', 'ibuprofen-600'],
  },
  {
    id: 'elif-d',
    name: 'Elif D.',
    born: '1974-11-22',
    medicines: [{ id: 'elif-d-medicine-1', product: 'sleep-drops', ordered: '2026-08-05' }],
    allergies: [
      {
        id: 'elif-d-allergy-1',
        name: 'Ibuprofen',
        code: {
          system: 'http://www.nlm.nih.gov/research/umls/rxnorm',
          code: '5640',
          display: 'ibuprofen',
        },
        verification: 'refuted',
      },
    ],
    tests: [{ id: 'elif-d-test-1', on: '2026-01-05', value: 1.1, status: 'final' }],
    offers: ['ibuprofen-600', 'lisinopril-10'],
  },
];
