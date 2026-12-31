/** What the made-up record system keeps. `src/records.ts` turns it into FHIR when a service asks. */
export interface Code {
  readonly system: string;
  readonly code: string;
  readonly display: string;
}

export interface Product {
  /** The short name on the screen. */
  readonly name: string;
  /** The code and name in RxNorm. Null for something a patient brought along. */
  readonly code: Code | null;
}

export interface Medicine {
  readonly id: string;
  readonly product: string;
  readonly ordered: string;
}

export interface Allergy {
  readonly id: string;
  readonly name: string;
  readonly code: Code;
  readonly verification: 'confirmed' | 'unconfirmed' | 'refuted';
}

/** Creatinine in blood, in mg/dL. */
export interface Test {
  readonly id: string;
  readonly on: string;
  readonly value: number;
  readonly status: 'final' | 'preliminary';
}

export interface Chart {
  readonly id: string;
  readonly name: string;
  readonly born: string;
  readonly medicines: readonly Medicine[];
  readonly allergies: readonly Allergy[];
  readonly tests: readonly Test[];
  /** What can be ordered in the demo. The first one is chosen when the chart opens. */
  readonly offers: readonly string[];
}

/** An order for the count. The number from 0 to 99 decides how the made-up clinician answers a card. */
export type CountedOrder = readonly [id: string, patient: string, product: string, dice: number];
