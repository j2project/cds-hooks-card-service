import type { Exchange } from '../client';
import type { State } from '../record-system';
import { Badge, More } from '../system';
import type { Tone } from '../system';

const MOMENT = { 'patient-view': 'a chart was opened', 'order-sign': 'Sign was pressed' } as const;

function outcome({ came }: Exchange): { word: string; tone: Tone } {
  if (came.is === 'nothing') return { word: 'No answer yet', tone: 'plain' };
  if (came.is === 'gone') return { word: 'Nobody answered', tone: 'plain' };
  return { word: String(came.status), tone: came.status === 200 ? 'supported' : 'check' };
}

/** JSON as text. It can be longer than its place, so the keyboard can reach it and scroll. */
function Text({ title, about, value }: { title: string; about: string; value: string }) {
  return (
    <div className="wire">
      <h4 className="small">{title}</h4>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- so the keyboard can scroll it */}
      <pre tabIndex={0} role="region" aria-label={`${title}: ${about}`}>
        {value}
      </pre>
    </div>
  );
}

function Wire({ exchange }: { exchange: Exchange }) {
  const { title, service, sent, signature, came } = exchange;
  const { word, tone } = outcome(exchange);
  const back =
    came.is === 'answer'
      ? JSON.stringify(came.body, null, 2)
      : came.is === 'gone'
        ? 'The request never got to the service.'
        : 'Nothing has come back yet.';
  return (
    <section className="exchange" aria-label={`Request: ${title}`}>
      <div className="row">
        <h3>{title}</h3>
        <Badge tone={tone}>{word}</Badge>
        {came.is === 'answer' && (
          <span className="small muted num">{Math.max(1, Math.round(came.ms))} ms</span>
        )}
      </div>
      <div className="wires">
        <Text
          title="Sent"
          about={title}
          value={`POST /cds-services/${service}\nAuthorization: ${signature}\n\n${JSON.stringify(sent, null, 2)}`}
        />
        <Text title="Came back" about={title} value={back} />
      </div>
      <p className="small muted">
        Log line of the service:{' '}
        <code>{came.is === 'answer' && came.line ? came.line : 'none so far'}</code>
      </p>
    </section>
  );
}

/** For the visitors who want to see the traffic. It starts closed, so the record stays calm. */
export function Strip({ traffic: { hook, exchanges } }: { traffic: State['traffic'] }) {
  const words = exchanges.map((e) => outcome(e).word).join(', ');
  return (
    <div className="j-card strip">
      <More
        icon="code"
        title={
          <span>
            What was sent, and what came back{' '}
            {exchanges.length > 0 && (
              <span className="small muted">
                {exchanges.length} {exchanges.length === 1 ? 'request' : 'requests'}: {words}
              </span>
            )}
          </span>
        }
      >
        <div className="stack">
          <p className="small muted">
            <code>{hook}</code>: {MOMENT[hook]}. The signature is made in this tab and shown
            shortened. The service gets the public half of the key as a setting.
          </p>
          {exchanges.map((e) => (
            <Wire key={e.id} exchange={e} />
          ))}
        </div>
      </More>
    </div>
  );
}
