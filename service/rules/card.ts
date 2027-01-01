import type { Asked, FhirRecord } from '../shape';

export type Hook = 'patient-view' | 'order-sign';
export type Indicator = 'info' | 'warning' | 'critical';

/** What a rule has to say. The handler turns it into a card and gives it its numbers. */
export interface Advice {
  readonly indicator: Indicator;
  readonly summary: string;
  readonly detail: string;
  /** The order that can be taken back. Without it there is nothing to press. */
  readonly orderId?: string | undefined;
}

export interface Rule {
  readonly id: string;
  readonly hook: Hook;
  readonly title: string;
  readonly description: string;
  /** The one entry this rule can’t do without, and the question that fills it. */
  readonly needs: {
    readonly key: string;
    readonly query: string;
    readonly called: string;
    readonly kind: Exclude<FhirRecord['resourceType'], 'Other'>;
  };
  /** Reasons for turning the card down, in the words of the person who does. */
  readonly reasons: Readonly<Record<string, string>>;
  /** No clock, no network, no memory: the same records always give the same advice. */
  readonly decide: (asked: Asked) => readonly Advice[];
}

export interface Card {
  readonly uuid: string;
  readonly summary: string;
  readonly detail: string;
  readonly indicator: Indicator;
  readonly source: { readonly label: string; readonly url: string };
  readonly suggestions?: readonly {
    readonly label: string;
    readonly uuid: string;
    readonly actions: readonly {
      readonly type: 'delete';
      readonly description: string;
      readonly resourceId: string;
    }[];
  }[];
  readonly selectionBehavior?: 'at-most-one';
  readonly overrideReasons?: readonly {
    readonly code: string;
    readonly system: string;
    readonly display: string;
  }[];
}

const HOME = 'https://github.com/j2project/cds-hooks-card-service';

/** What wasn’t checked must never look like “nothing found”, so the card says which one it was. */
export const notChecked = (which: string, look: string): Advice => ({
  indicator: 'info',
  summary: 'Not checked: no code we know',
  detail: `${which} couldn’t be compared. Please look yourself whether ${look}.`,
});

/** The shape of the standard. A card with a suggestion also has to say how many may be chosen. */
export function toCard(rule: Rule, advice: Advice, newId: () => string): Card {
  const card = {
    uuid: newId(),
    summary: advice.summary,
    detail: advice.detail,
    indicator: advice.indicator,
    source: {
      label: 'Example rule for this demonstration',
      url: `${HOME}/blob/main/docs/technical-specification.md`,
    },
  };
  if (advice.orderId === undefined) return card;
  return {
    ...card,
    suggestions: [
      {
        label: 'Take it back',
        uuid: newId(),
        actions: [
          {
            type: 'delete',
            description: 'Takes this order back before it’s signed. Nothing else changes.',
            resourceId: `MedicationRequest/${advice.orderId}`,
          },
        ],
      },
    ],
    selectionBehavior: 'at-most-one',
    overrideReasons: Object.entries(rule.reasons).map(([code, display]) => ({
      code,
      system: `${HOME}#reasons`,
      display,
    })),
  };
}
