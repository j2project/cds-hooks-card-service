import type { ReactNode } from 'react';
import { LOST } from '../record-system';
import type { RecordSystem, State } from '../record-system';
import { nameOf } from '../records';
import { Button, Choices, Heading, Note } from '../system';
import { pressBegan } from './press';

/** What the reason became. It says “arrived” only after the service has said so. */
const TOLD: Record<State['told'], string | null> = {
  nothing: null,
  sending: 'Your answer is on its way to the service.',
  sent: 'Your answer went back to the service.',
  lost: LOST,
};

export function OrderPanel({
  state: { desk, product, told },
  offers,
  open,
  system,
}: {
  state: State;
  offers: readonly string[];
  /** How many cards stand beside the order. */
  open: number;
  system: RecordSystem;
}) {
  const place = (children: ReactNode) => (
    <section className="order" aria-label="Order" data-keep tabIndex={-1}>
      {children}
    </section>
  );
  const another = (
    <Button
      key="another"
      tip="Closes this order and starts another one for the same patient"
      onClick={() => system.writeAnother()}
    >
      Write another order
    </Button>
  );

  if (desk.is === 'signed')
    return place(
      <>
        <Heading level={2}>{nameOf(product)}</Heading>
        <Note tone="supported" icon="check">
          Signed
        </Note>
        {TOLD[told] !== null && <p className="small muted">{TOLD[told]}</p>}
        <div className="row">{another}</div>
      </>,
    );
  if (desk.is === 'takenBack')
    return place(
      <>
        <Heading level={2}>{nameOf(product)}</Heading>
        <Note tone="past" icon="undo">
          Taken back. It wasn’t signed.
        </Note>
        <div className="row">
          <Button
            key="undo"
            icon="undo"
            tip="Puts the order back, unsigned, with its card"
            onClick={() => system.undo()}
          >
            Undo
          </Button>
          {another}
        </div>
      </>,
    );

  const asking = desk.is === 'asking';
  return place(
    <>
      <Heading level={2}>New order</Heading>
      <Choices
        legend="Medicine"
        options={offers.map((key) => ({ key, label: nameOf(key) }))}
        value={product}
        onChange={(key) => system.choose(key)}
      />
      <div className="row">
        <Button
          key="sign"
          data-own-time
          variant="primary"
          icon="edit"
          tip={
            desk.is === 'open'
              ? 'Signs the order as it is, whatever stands beside it'
              : 'Asks both checks for advice. Without any, the order is signed right away'
          }
          blocked={asking && 'Asking both checks. It takes half a second at most'}
          // The same button asks first and signs next. A held key means only the first of the two.
          onKeyDown={(e) => {
            if (e.repeat) e.preventDefault();
          }}
          onClick={() => system.sign(pressBegan())}
        >
          {desk.is === 'open' ? 'Sign now' : 'Sign'}
        </Button>
        {asking && <span className="small muted waits">Asking both checks</span>}
        {desk.is === 'open' && (
          <span className="small muted">
            Not signed yet.{open > 0 ? ' You can sign with or without an answer.' : ''}
          </span>
        )}
      </div>
    </>,
  );
}
