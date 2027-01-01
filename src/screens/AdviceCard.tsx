import { useState } from 'react';
import { safeLink } from '../answers';
import type { Card, Reason } from '../answers';
import type { Missing } from '../client';
import { canAnswer } from '../desk';
import type { Checks, Shown, Standing } from '../desk';
import { unreadableWords, wordFor } from '../record-system';
import type { RecordSystem } from '../record-system';
import { Badge, Button, Note } from '../system';
import type { IconName, Tone } from '../system';

const LOOK: Record<Card['indicator'], { tone: Tone; icon: IconName }> = {
  critical: { tone: 'stopped', icon: 'emergency' },
  warning: { tone: 'check', icon: 'lookCloser' },
  info: { tone: 'plain', icon: 'info' },
};

export interface AnswerActions {
  readonly standing: Standing;
  readonly keep: (reason: Reason | null) => void;
  readonly takeBack: (suggestion: string) => void;
  readonly answerAgain: () => void;
}

/** One piece of advice. Its text comes from another system, so it’s shown as text and nothing else. */
export function AdviceCard({
  shown: { card, late },
  title,
  actions,
}: {
  shown: Shown;
  title: string;
  actions?: AnswerActions;
}) {
  const { tone, icon } = LOOK[card.indicator];
  const link = safeLink(card.source.url);
  return (
    <article
      className="j-card j-card--tone advice"
      data-tone={tone}
      data-keep
      tabIndex={-1}
      aria-label={`${wordFor(card)}: ${card.summary}`}
    >
      <div className="row">
        <Badge tone={tone} icon={icon}>
          {wordFor(card)}
        </Badge>
        {late && (
          <Badge tone="plain" icon="waiting">
            Late
          </Badge>
        )}
        <span className="small muted">{title}</span>
      </div>
      <h3>{card.summary}</h3>
      {card.detail && <p>{card.detail}</p>}
      <p className="small muted">
        Source:{' '}
        {link ? (
          <a href={link} target="_blank" rel="noreferrer">
            {card.source.label}
          </a>
        ) : (
          card.source.label
        )}
      </p>
      {actions && canAnswer(card) && <Answers card={card} {...actions} />}
    </article>
  );
}

/** The pressed button goes away with its row. The focus moves to the text that comes next, never to a button. */
const focusOn = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

const WITHOUT = {
  signed: 'You signed without an answer to this card',
  takenBack: 'No answer. The order was taken back',
} as const;

function Answers({ card, standing, keep, takeBack, answerAgain }: AnswerActions & { card: Card }) {
  const [asking, ask] = useState(false);
  const reasons = card.overrideReasons ?? [];
  if (standing.is === 'kept')
    return (
      <div className="row">
        <Badge tone="person">
          {standing.reason ? `Kept: ${standing.reason.display}` : 'You kept your order'}
        </Badge>
        {standing.order === 'takenBack' && (
          <span className="small muted">Then the order was taken back.</span>
        )}
        {standing.order === 'open' && (
          <Button
            key="again"
            variant="quiet"
            icon="undo"
            tip="Opens this card again, so you can answer it differently"
            onClick={() => {
              ask(false);
              answerAgain();
            }}
          >
            Answer again
          </Button>
        )}
      </div>
    );
  if (standing.is === 'accepted') return <Badge tone="person">You took the order back</Badge>;
  if (standing.is === 'unanswered') return <Badge tone="plain">{WITHOUT[standing.order]}</Badge>;

  const { last } = standing;
  const done = last
    ? 'keeps your order and signs it'
    : 'keeps your order. The other card stays open';
  if (asking)
    return (
      <fieldset className="reasons" ref={focusOn} tabIndex={-1}>
        <legend className="small">
          Why keep it? One tap{last ? ', and the order is signed' : ''}.
        </legend>
        {reasons.map((r) => (
          <Button key={r.code} wide tip={`Sends this reason back, ${done}`} onClick={() => keep(r)}>
            {r.display}
          </Button>
        ))}
        <Button
          key="back"
          variant="quiet"
          icon="arrowLeft"
          tip="Goes back to the two answers. Nothing is recorded"
          onClick={(e) => {
            focusOn(e.currentTarget.closest('article'));
            ask(false);
          }}
        >
          Back
        </Button>
      </fieldset>
    );
  return (
    <div className="answers">
      <Button
        key="keep"
        tip={
          reasons.length > 0 ? 'Asks for a reason, then the order stays as it is' : `This ${done}`
        }
        onClick={() => (reasons.length > 0 ? ask(true) : keep(null))}
      >
        Keep my order
      </Button>
      {(card.suggestions ?? []).map((s) => (
        <Button key={s.uuid} tip={s.actions[0].description} onClick={() => takeBack(s.uuid)}>
          {s.label}
        </Button>
      ))}
    </div>
  );
}

const WHY: Record<Missing, string> = {
  slow: 'No answer came within half a second.',
  refused: 'The service couldn’t answer.',
  gone: 'The service can’t be reached.',
  unreadable: 'The answer couldn’t be read.',
};

/** What wasn’t checked. Without these lines an empty place would look like “all fine”. */
export function MissingLines({
  missing,
  unreadable,
  checks,
  system,
}: {
  missing: readonly string[];
  unreadable: number;
  checks: Checks;
  system: RecordSystem;
}) {
  const reasons = new Set(
    Object.values(checks).flatMap((c) => (c.is === 'missing' ? [WHY[c.why]] : [])),
  );
  return (
    <>
      {missing.length > 0 && (
        <Note tone="plain" icon="missing">
          <span>
            Advice wasn’t available: {missing.map((m) => system.titleOf(m)).join(', ')}.{' '}
            <span className="muted">{[...reasons].join(' ')}</span>
          </span>
        </Note>
      )}
      {unreadable > 0 && (
        <Note tone="plain" icon="missing">
          {unreadableWords(unreadable)}
        </Note>
      )}
    </>
  );
}
