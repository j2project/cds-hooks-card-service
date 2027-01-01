import { useEffect, useState } from 'react';
import { FIGURES } from './data/figures';
import type { RecordSystem } from './record-system';
import { CountPanel } from './screens/CountPanel';
import { RecordScreen } from './screens/RecordScreen';
import { start } from './start';
import type { Loaded } from './start';
import { Icon, Shell, Skeleton, StateMessage, usePageTitle } from './system';

const NAME = 'CDS Hooks Card Service';

function useOnce<T>(load: () => Promise<T>): Loaded<T> {
  const [state, set] = useState<Loaded<T>>({ is: 'loading' });
  useEffect(() => {
    let here = true;
    load().then(
      (value) => here && set({ is: 'ready', value }),
      () => here && set({ is: 'failed' }),
    );
    return () => {
      here = false;
    };
  }, [load]);
  return state;
}

function Intro() {
  return (
    <header className="intro">
      <div className="stack stack--s">
        <h1>Sign an order. Advice has half a second.</h1>
        <p>
          This made-up record system asks a small service before an order is signed. The answer is a
          card with a reason, or nothing. Both run in your own tab, and nothing leaves it.
        </p>
      </div>
      <p className="figure">
        <strong className="num">{FIGURES.for100}</strong>
        <span>
          cards for 100 made-up orders.{' '}
          <a href="#count">
            How they were answered
            <Icon name="arrowRight" size="s" />
          </a>
        </span>
      </p>
    </header>
  );
}

function Page() {
  usePageTitle(NAME);
  const system = useOnce<RecordSystem>(start);
  return (
    <div className="stack stack--l">
      <Intro />
      {system.is === 'loading' && (
        <div className="j-card">
          <Skeleton label="Starting the record system and the service in this tab" />
        </div>
      )}
      {system.is === 'failed' && (
        <div className="j-card">
          <StateMessage
            icon="stopped"
            tone="stopped"
            title="The service couldn’t start here"
            level={2}
          >
            It needs a browser that can sign requests, and an address that starts with https. Please
            open the page in a current version of your browser.
          </StateMessage>
        </div>
      )}
      {system.is === 'ready' && <RecordScreen system={system.value} />}
      <CountPanel {...FIGURES} />
    </div>
  );
}

export function App() {
  return (
    <Shell
      name={NAME}
      slug="cds-hooks-card-service"
      purpose="Advice at the moment an order is signed: one card with a reason, or nothing, within half a second."
      tryThis={[
        'Sign the first order. A card says that the medicine is already on the list. Keep the order with a reason, or take it back.',
        'Open the chart of Tomas R. and sign. The card is critical, and the order can still be signed.',
        'Choose “Slow” under the record and sign again. The order waits half a second, and then goes on without advice.',
      ]}
      limits={[
        'The three rules are examples. They aren’t medical guidance.',
        'Everybody in the charts is made up. So are the orders and the number of cards.',
        'Plain code finds the matches. No AI model is running.',
        'The service runs in this tab. No request leaves the page.',
        'An empty answer means that a rule didn’t apply. It doesn’t mean that an order is safe.',
        'Only the light or dark theme is kept. Reloading the page starts everything else again.',
      ]}
      caseStudy={false}
    >
      <Page />
    </Shell>
  );
}
