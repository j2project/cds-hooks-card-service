import type { ReactNode } from 'react';
import type { Allergy, Chart } from '../data/types';
import { cardsIn, missingIn, unreadableIn } from '../desk';
import type { Checks } from '../desk';
import { TODAY } from '../record-system';
import type { RecordSystem } from '../record-system';
import { nameOf } from '../records';
import { Badge, Heading, Icon } from '../system';
import type { IconName } from '../system';
import { AdviceCard, MissingLines } from './AdviceCard';
import { ageOf, day } from './words';

function Group({
  icon,
  title,
  empty,
  children,
}: {
  icon: IconName;
  title: string;
  empty: boolean;
  children: ReactNode;
}) {
  return (
    <section className="facts" aria-label={title}>
      <h3>
        <Icon name={icon} size="s" />
        {title}
      </h3>
      {empty ? <p className="muted small">Nothing on file</p> : <ul>{children}</ul>}
    </section>
  );
}

const NONE_KNOWN = 'No known allergies';
const SURE: Record<Allergy['verification'], string> = {
  confirmed: 'Confirmed',
  unconfirmed: 'Not confirmed',
  refuted: 'Ruled out',
};

/** What is on file, and the card of the check that is asked when a chart opens. */
export function ChartFacts({
  chart,
  checks,
  system,
}: {
  chart: Chart;
  checks: Checks;
  system: RecordSystem;
}) {
  return (
    <section className="chart" aria-label={`Chart of ${chart.name}`}>
      <Heading level={2} sub={`Born ${day(chart.born)}, ${ageOf(chart.born)} years old`}>
        {chart.name}
      </Heading>
      <Group icon="pill" title="Active medicines" empty={chart.medicines.length === 0}>
        {chart.medicines.map((m) => (
          <li key={m.id}>
            {nameOf(m.product)}
            <span className="muted small">
              {m.ordered === TODAY ? 'Signed today, in this tab' : `Ordered ${day(m.ordered)}`}
            </span>
          </li>
        ))}
      </Group>
      <Group icon="allergy" title="Allergies" empty={chart.allergies.length === 0}>
        {chart.allergies.map((a) => (
          <li key={a.id}>
            {a.name}
            {a.name !== NONE_KNOWN && <span className="muted small">{SURE[a.verification]}</span>}
          </li>
        ))}
      </Group>
      <Group icon="lab" title="Kidney tests" empty={chart.tests.length === 0}>
        {chart.tests.toReversed().map((t) => (
          <li key={t.id}>
            <span>
              <span className="num">Creatinine {t.value.toFixed(1)} mg/dL</span>{' '}
              {t.status === 'preliminary' && <Badge tone="check">Preliminary</Badge>}
            </span>
            <span className="muted small">
              {day(t.on)}
              {t.status === 'final' ? ', final' : ''}
            </span>
          </li>
        ))}
      </Group>
      <MissingLines
        missing={missingIn(checks)}
        unreadable={unreadableIn(checks)}
        checks={checks}
        system={system}
      />
      {cardsIn(checks).map((s) => (
        <AdviceCard key={s.card.uuid} shown={s} title={system.titleOf(s.service)} />
      ))}
    </section>
  );
}
