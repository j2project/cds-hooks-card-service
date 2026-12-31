import type { Rule } from './card';
import { newerResult } from './newer-result';
import { recordedAllergy } from './recorded-allergy';
import { sameMedicineTwice } from './same-medicine-twice';

/** One service for each rule. A missing record then stops one rule, and not all of them. */
export const RULES: readonly Rule[] = [sameMedicineTwice, recordedAllergy, newerResult];

export const findRule = (id: string): Rule | undefined => RULES.find((r) => r.id === id);

export { toCard } from './card';
export type { Card, Indicator, Rule } from './card';
