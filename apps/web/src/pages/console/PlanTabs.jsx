import { Link, useParams } from 'react-router-dom';

// FITNESS PLANS' KINDS (ROADMAP Stage 2 24a-ii, 24c): one menu line, Fitness plans, and each kind of plan
// a tab across the top of its page (Kd, 2026-11-06: never a menu line for each kind).
const KINDS = [
  { kind: 'meal', label: 'Meal plans', to: (slug) => `/console/${slug}/plans` },
  { kind: 'run', label: 'Run plans', to: (slug) => `/console/${slug}/plans/runs` },
];

export default function PlanTabs({ on }) {
  const { orgSlug } = useParams();
  return (
    <nav className="c-utabs" aria-label="Kind of plan">
      {KINDS.map((k) => (
        <Link key={k.kind} to={k.to(orgSlug)} aria-current={on === k.kind ? 'page' : undefined} className={on === k.kind ? 'c-utab c-utab-on' : 'c-utab'}>
          {k.label}
        </Link>
      ))}
    </nav>
  );
}
