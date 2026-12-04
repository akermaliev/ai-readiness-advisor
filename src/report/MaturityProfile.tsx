import { MATURITY_LEVELS, questionMinimum, type MaturityAssessment } from '../engine';
import { METHODOLOGY_VERSION } from '../site';
import { Section } from '../ui/primitives';
import { dimensionLabel } from './lookups';
import { MaturityChart } from './MaturityChart';
import type { MaturityChartData } from './chartGeometry';

/**
 * v1.4 — first section: the seven-sided chart, the profile pattern and its one sentence. The
 * pattern describes the shape only; "Fix this first" stays the only "do this first".
 */
export function MaturityProfile({ maturity, chart }: { maturity: MaturityAssessment; chart: MaturityChartData }) {
  return (
    <Section index={1} title="Maturity profile">
      <MaturityChart data={chart} />
      {chart.after !== null && (
        <p className="mt-2 text-center text-xs text-ink-2" data-testid="chart-after-detail">
          Dashed outline: {dimensionLabel(chart.after.dimensionId)} at {chart.after.scores[chart.after.dimensionId]} once it reaches Level 4; every other dimension unchanged.
        </p>
      )}
      <div className="mt-5 border-t border-line pt-4">
        <p className="text-lg font-semibold text-ink" data-testid="pattern-label">{maturity.patternLabel}</p>
        <p className="mt-1 text-sm text-ink-2" data-testid="pattern-description">{maturity.patternDescription}</p>
        <p className="mt-3 text-xs font-medium text-ink-2" data-testid="maturity-basis">Levels estimated from unverified self-report</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-3">
          {MATURITY_LEVELS.map((l) => `Level ${l.level} ${l.label} (${l.minPoints}-${l.maxPoints} of 20)`).join(' · ')}.
          {' '}A level also needs every answer in the dimension at a minimum: Level 3 at least {questionMinimum(3)}, Level 4 at least{' '}
          {questionMinimum(4)}, Level 5 at least {questionMinimum(5)} (Q4.2 &ldquo;Yes, with documented controls&rdquo; counts as a top answer).
          {' '}There is no overall level. <span data-testid="methodology-version">Methodology v{METHODOLOGY_VERSION}</span>.
        </p>
      </div>
    </Section>
  );
}
