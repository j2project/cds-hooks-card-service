import { cardsIn, missingIn, standingOf, unreadableIn } from '../desk';
import type { Desk } from '../desk';
import type { RecordSystem } from '../record-system';
import { AdviceCard, MissingLines } from './AdviceCard';
import { pressBegan } from './press';

/** The place beside the order. When there is nothing to say, it says nothing. */
export function Advice({ desk, system }: { desk: Desk; system: RecordSystem }) {
  const beside = desk.is === 'writing' || desk.is === 'asking' ? null : desk;
  const checks = beside?.checks ?? {};
  const missing = missingIn(checks);
  const unreadable = unreadableIn(checks);
  const empty = cardsIn(checks).length === 0 && missing.length === 0 && unreadable === 0;
  return (
    <section
      className="advice-place"
      aria-label="Advice for this order"
      data-empty={empty || undefined}
    >
      {empty && (
        <p className="small muted">Advice stands here, beside the order, when there is any.</p>
      )}
      <MissingLines missing={missing} unreadable={unreadable} checks={checks} system={system} />
      {beside &&
        cardsIn(checks).map((s) => (
          <AdviceCard
            key={s.card.uuid}
            shown={s}
            title={system.titleOf(s.service)}
            actions={{
              standing: standingOf(beside, s.card),
              keep: (reason) => system.keep(s.card.uuid, reason, pressBegan()),
              takeBack: (suggestion) => system.takeBack(s.card.uuid, suggestion, pressBegan()),
              answerAgain: () => system.answerAgain(s.card.uuid),
            }}
          />
        ))}
    </section>
  );
}
