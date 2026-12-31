import { afterEach, beforeEach, vi } from 'vitest';
import type { Card } from '../src/answers';
import type { Behavior } from '../src/behavior';
import type { Send } from '../src/client';
import { PATIENTS } from '../src/data/patients';
import { cardsIn, missingIn, unreadableIn } from '../src/desk';
import { RecordSystem } from '../src/record-system';
import { openTab } from '../src/tab';
import type { Tab } from '../src/tab';

/**
 * For tests of the simulator against the real service, in one process. Its clock is held still, so nothing here depends on
 * how fast this computer is: time passes only when a test says so.
 */
export function holdTheClock() {
  vi.setConfig({ testTimeout: 30_000 });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}
export const pass = (ms: number) => vi.advanceTimersByTime(ms);

/** Lets signatures and answers finish, also on a busy computer. The clock moves only when a step is given. */
export async function until(done: () => boolean, what: string, step = 0) {
  const start = performance.now();
  while (performance.now() - start < 10_000) {
    if (done()) return;
    if (step > 0) pass(step);
    await new Promise((ok) => setImmediate(ok));
  }
  throw new Error(`never happened: ${what}`);
}

/** An answer that is there still has to be read. That takes a few turns and no time. */
export async function settle() {
  for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok));
}

export async function desk(
  patient: string,
  behavior: Behavior = 'normal',
  send?: (t: Tab) => Send,
) {
  const tab = await openTab();
  const system = new RecordSystem(tab.client, send?.(tab) ?? tab.send, PATIENTS, patient);
  await until(() => Object.keys(system.state().chart).length > 0, 'the chart is checked');
  if (behavior !== 'normal') system.setBehavior(behavior);
  const now = () => system.state().desk;
  const checks = () => {
    const d = now();
    return d.is === 'writing' ? {} : d.checks;
  };
  return {
    tab,
    system,
    now,
    cards: () => cardsIn(checks()),
    missing: () => missingIn(checks()),
    unreadable: () => unreadableIn(checks()),
    is: (is: string) => until(() => now().is === is, `the desk is ${is}, it’s ${now().is}`),
  };
}
export const suggestionOf = (card: Card | undefined) => card?.suggestions?.[0]?.uuid ?? '';
