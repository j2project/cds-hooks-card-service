import type { Figures, RuleFigures } from '../count';
import { Facts, Heading } from '../system';

function RuleCount({ rule }: { rule: RuleFigures }) {
  const { title, advice, notChecked, takenBack, kept, ignored, reason } = rule;
  return (
    <section className="rule stack" aria-label={title}>
      <h3>{title}</h3>
      <Facts
        items={[
          [
            'Cards with advice',
            <span className="num" key="a">
              {advice}
            </span>,
          ],
          [
            '“Not checked”',
            <span className="num" key="n">
              {notChecked}
            </span>,
          ],
          [
            'Turned down',
            <span className="num" key="k">
              {kept} of {advice}
            </span>,
          ],
          [
            'Order taken back',
            <span className="num" key="t">
              {takenBack}
            </span>,
          ],
          [
            'No answer',
            <span className="num" key="i">
              {ignored}
            </span>,
          ],
        ]}
      />
      {reason && (
        <p className="small muted">
          Most frequent reason: “{reason.text}”, {reason.times} times.
        </p>
      )}
    </section>
  );
}

/** The number that decides whether anybody still reads the cards. */
export function CountPanel({ orders, cards, for100, rules }: Figures) {
  const unchecked = rules.reduce((n, r) => n + r.notChecked, 0);
  return (
    <section id="count" className="j-card stack count" aria-labelledby="count-title">
      <Heading level={2} icon="gauge" tile id="count-title">
        How many cards is that?
      </Heading>
      <p className="measure">
        {orders} made-up orders went through this service, with made-up answers. They brought{' '}
        {cards} cards, or <strong>{for100} for 100 orders</strong>. {unchecked} of the {cards} only
        say that something couldn’t be checked, because a record had no code the service knows. It
        says nothing about a real clinic.
      </p>
      <div className="rules">
        {rules.map((r) => (
          <RuleCount key={r.id} rule={r} />
        ))}
      </div>
      <p className="small muted measure">
        A rule that is turned down again and again should be looked at. That takes a person. The
        third rule speaks when a chart opens, so it isn’t in these numbers.
      </p>
    </section>
  );
}
