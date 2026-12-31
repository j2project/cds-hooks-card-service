import { ALL_BEHAVIORS, BEHAVIORS } from '../behavior';
import type { Behavior } from '../behavior';
import { Choices } from '../system';

/** Not a part of the record system. It lets a visitor see what happens when the service isn’t well. */
export function DemoControl({
  value,
  onChange,
}: {
  value: Behavior;
  onChange: (b: Behavior) => void;
}) {
  return (
    <section className="control" aria-label="Demo control">
      <Choices
        legend="Demo control: how does the service behave?"
        options={ALL_BEHAVIORS.map((key) => ({ key, label: BEHAVIORS[key].label }))}
        value={value}
        onChange={onChange}
      />
      <p className="small muted">
        {BEHAVIORS[value].hint} Choosing another one opens the chart again.
      </p>
    </section>
  );
}
