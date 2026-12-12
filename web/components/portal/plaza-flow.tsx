/**
 * The single participation-flow band shared by all four plazas (Owner round-5:
 * unify style + component, and give materials the band it lacked). Numbered
 * paper seals joined by a dashed rail; horizontal on desktop, a vertical
 * timeline under 900px. Copy stays per-plaza; only the chrome is shared.
 */
export interface PlazaFlowStep {
  title: string;
  description: string;
}

export interface PlazaFlowProps {
  label: string;
  steps: readonly PlazaFlowStep[];
  lead?: string;
  support?: string;
}

export function PlazaFlow({ label, steps, lead, support }: PlazaFlowProps) {
  return (
    <section className="plaza-flow" data-steps={steps.length} aria-label={label}>
      <div className="plaza-flow__head">
        <h2 className="plaza-flow__label">{label}</h2>
        {lead ? <p className="plaza-flow__lead">{lead}</p> : null}
      </div>
      <ol className="plaza-flow__steps">
        {steps.map((step, index) => (
          <li className="plaza-flow__step" key={step.title}>
            <span className="plaza-flow__rail" aria-hidden="true">
              <span className="plaza-flow__node">{index + 1}</span>
              <span className="plaza-flow__line" />
            </span>
            <h3 className="plaza-flow__title">{step.title}</h3>
            <p className="plaza-flow__desc">{step.description}</p>
          </li>
        ))}
      </ol>
      {support ? <p className="plaza-flow__support">{support}</p> : null}
    </section>
  );
}