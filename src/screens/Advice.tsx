import { canAnswer } from '../desk';
import type { Desk, Shown } from '../desk';
import type { RecordSystem } from '../record-system';
import { AdviceCard, MissingLines } from './AdviceCard';

/** The place beside the order. When there is nothing to say, it says nothing. */
export function Advice({
  cards,
  missing,
  unreadable,
  desk,
  system,
}: {
  cards: readonly Shown[];
  missing: readonly string[];
  unreadable: number;
  desk: Desk;
  system: RecordSystem;
}) {
  const answers = desk.is === 'writing' || desk.is === 'asking' ? {} : desk.answers;
  const unanswered = cards.filter((s) => canAnswer(s.card) && !Object.hasOwn(answers, s.card.uuid));
  const empty = cards.length === 0 && missing.length === 0 && unreadable === 0;
  return (
    <section
      className="advice-place"
      aria-label="Advice for this order"
      data-empty={empty || undefined}
    >
      {empty && (
        <p className="small muted">Advice stands here, beside the order, when there is any.</p>
      )}
      <MissingLines
        missing={missing}
        unreadable={unreadable}
        checks={desk.is === 'writing' ? {} : desk.checks}
        system={system}
      />
      {cards.map((s) => (
        <AdviceCard
          key={s.card.uuid}
          shown={s}
          title={system.titleOf(s.service)}
          actions={{
            answer: Object.hasOwn(answers, s.card.uuid) ? answers[s.card.uuid] : undefined,
            open: desk.is === 'open',
            last: unanswered.length === 1,
            keep: (reason) => system.keep(s.card.uuid, reason),
            takeBack: (suggestion) => system.takeBack(s.card.uuid, suggestion),
            answerAgain: () => system.answerAgain(s.card.uuid),
          }}
        />
      ))}
    </section>
  );
}
