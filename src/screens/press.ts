/**
 * When the press behind a click began. A finger can already be down when a card appears, and then the click comes
 * after it. Times are in milliseconds, on the clock of `performance.now()`.
 */
let began: number | null = null;
let ended: number | null = null;

/** A click comes together with its release. Some touch screens wait a moment. */
const TOGETHER = 350;
const PRESSES: readonly string[] = ['Enter', ' '];

const down = () => {
  began = performance.now();
  ended = null;
};
const up = () => {
  ended = performance.now();
};
const forget = () => {
  began = null;
};

document.addEventListener('pointerdown', down, true);
document.addEventListener('pointerup', up, true);
document.addEventListener('pointercancel', forget, true);
document.addEventListener(
  'keydown',
  (e) => {
    // A held key says “keydown” again and again. The press began with the first one.
    if (PRESSES.includes(e.key) && !e.repeat) down();
  },
  true,
);
document.addEventListener('keyup', up, true);
window.addEventListener('blur', forget);

/**
 * A click can also come without a press, from a screen reader or a voice. It began when it came.
 * Each press counts once, so an old one can never hold up a later click.
 */
export function pressBegan(): number {
  const now = performance.now();
  const old = began === null || (ended !== null && now - ended > TOGETHER);
  const start = old || began === null ? now : began;
  forget();
  return start;
}
