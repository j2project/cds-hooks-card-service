import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { MouseEvent } from 'react';
import { PATIENTS } from '../data/patients';
import { cardsIn, missingIn, unreadableIn } from '../desk';
import type { RecordSystem } from '../record-system';
import { TabPanel, Tabs, useAnnounce, useKeepFocus } from '../system';
import { Advice } from './Advice';
import { ChartFacts } from './ChartFacts';
import { DemoControl } from './DemoControl';
import { OrderPanel } from './OrderPanel';
import { Strip } from './Strip';

const BASE = 'chart';

/**
 * A double-click means its first half. The screen changes in between, and the second half would press
 * whatever stands there by then: “Sign now”, a reason, or another medicine.
 */
function onlyTheFirst(e: MouseEvent) {
  if (e.detail < 2) return;
  e.preventDefault();
  e.stopPropagation();
}

/** The record system as one screen: the open charts, one chart, its order, and the advice beside it. */
export function RecordScreen({ system }: { system: RecordSystem }) {
  const state = useSyncExternalStore(system.subscribe, system.state);
  const area = useRef<HTMLDivElement>(null);
  useKeepFocus(area);
  const say = useAnnounce();
  const { news } = state;
  useEffect(() => {
    if (news.text !== '') say(news.text);
  }, [news, say]);

  const { desk } = state;
  // On a phone the card stands below the order. Whichever of the two has news comes into sight.
  useEffect(() => {
    const place = { open: '.advice-place', signed: '.order', takenBack: '.order' };
    if (desk.is === 'writing' || desk.is === 'asking') return;
    area.current?.querySelector(place[desk.is])?.scrollIntoView({ block: 'nearest' });
  }, [desk.is]);
  const checks = desk.is === 'writing' || desk.is === 'asking' ? {} : desk.checks;
  return (
    <div className="stack" ref={area}>
      <section className="j-card record" aria-label="Record system, a simulator">
        <Tabs
          label="Open charts"
          idBase={BASE}
          items={PATIENTS.map((p) => ({ key: p.id, label: p.name }))}
          value={state.patient}
          onChange={(id) => system.open(id)}
        />
        {PATIENTS.map((p) => (
          <TabPanel key={p.id} idBase={BASE} k={p.id} active={p.id === state.patient}>
            {p.id === state.patient && (
              <div className="record__body" onClickCapture={onlyTheFirst}>
                <ChartFacts chart={system.chart()} checks={state.chart} system={system} />
                <OrderPanel
                  key={`order ${p.id}`}
                  state={state}
                  offers={p.offers}
                  open={cardsIn(checks).length}
                  system={system}
                />
                <Advice
                  key={`advice ${p.id}`}
                  cards={cardsIn(checks)}
                  missing={missingIn(checks)}
                  unreadable={unreadableIn(checks)}
                  desk={desk}
                  system={system}
                />
              </div>
            )}
          </TabPanel>
        ))}
      </section>
      <Strip traffic={state.traffic} />
      <DemoControl value={state.behavior} onChange={(b) => system.setBehavior(b)} />
    </div>
  );
}
