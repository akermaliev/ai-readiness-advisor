import { useMemo, type ReactNode } from 'react';
import type { ReadinessInput, ScoringOutput } from '../data/types';
import { assessMaturity } from '../engine';
import { ConfidenceBanner } from './ConfidenceBanner';
import { CrossProfile } from './CrossProfile';
import { Diagnostics } from './Diagnostics';
import { DimensionBreakdown } from './DimensionBreakdown';
import { GateResults } from './GateResults';
import { Headline } from './Headline';
import { maturityChartData } from './chartGeometry';
import { MaturityProfile } from './MaturityProfile';

/**
 * Stage 4 — the deterministic report. Renders from `ScoringOutput` plus the answers (for the
 * v1.4 maturity levels and the fix plan); no network, no model. v1.4 order: maturity profile,
 * dimension cards, then the band and headline (secondary), then the rest as before.
 * `children` is the slot Stage 5 appends to.
 */
export function Report({ output, input, children }: { output: ScoringOutput; input: ReadinessInput; children?: ReactNode }) {
  const maturity = useMemo(() => assessMaturity(input.rubricAnswers), [input]);
  const chart = useMemo(() => maturityChartData(output, input, maturity), [output, input, maturity]);
  return (
    <div className="space-y-5" data-testid="report">
      <MaturityProfile maturity={maturity} chart={chart} />
      <DimensionBreakdown output={output} maturity={maturity} />
      <Headline output={output} />
      <Diagnostics output={output} maturity={maturity} />
      <GateResults output={output} />
      <ConfidenceBanner output={output} />
      <CrossProfile output={output} />
      {children}
    </div>
  );
}
