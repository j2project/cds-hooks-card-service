import type { Figures } from '../count';

/** Made by scripts/count.mjs. What the service said about the 200 made-up orders. */
export const FIGURES: Figures = {
  orders: 200,
  cards: 62,
  for100: 31,
  rules: [
    {
      id: 'same-medicine-twice',
      title: 'Same medicine twice',
      advice: 24,
      notChecked: 18,
      takenBack: 10,
      kept: 12,
      ignored: 2,
      reason: { text: 'It replaces the one on file', times: 6 },
    },
    {
      id: 'recorded-allergy',
      title: 'Recorded allergy',
      advice: 8,
      notChecked: 12,
      takenBack: 3,
      kept: 5,
      ignored: 0,
      reason: { text: 'The patient has had it since, without trouble', times: 3 },
    },
  ],
};
