import { questionBank } from '../data/questionBank';
import type { ScoringOutput } from '../data/types';
import type { AnswerNote, MaturityAssessment } from '../engine';
import { Section, StatusIcon } from '../ui/primitives';
import { dimensionName, NO_GAPS, NO_STRENGTHS } from './lookups';

const prompt = (n: AnswerNote): string => questionBank.find((q) => q.id === n.questionId)?.prompt ?? '';

function Notes({ title, empty, notes, testId }: { title: string; empty: string; notes: readonly AnswerNote[]; testId: string }) {
  return (
    <div className="text-sm" data-testid={testId}>
      {notes.length === 0
        ? <span className="text-ink-3">{empty}</span>
        : <>
          <span className="font-medium text-ink">{title}: </span>
          {notes.map((n, i) => (
            <span key={n.questionId} className="text-ink-2" title={prompt(n)}>{i > 0 && '; '}{n.text}</span>
          ))}
        </>}
    </div>
  );
}

/**
 * Section 2 — one card per dimension (v1.4): score, maturity level, the cap line when a
 * minimum caps it, strengths (top answers) and gaps (lowest answers), and the contribution
 * bar. One hue for the bars: each track's length is the dimension's weight (the most it can
 * contribute), the fill is what it contributes, so the empty part is points lost there.
 */
export function DimensionBreakdown({ output, maturity }: { output: ScoringOutput; maturity: MaturityAssessment }) {
  const maxWeight = Math.max(...output.dimensions.map((d) => d.weight));
  return (
    <Section index={2} title="Dimensions">
      <p className="mb-4 text-sm text-ink-2">
        Each card shows the dimension&rsquo;s score and level, the answers at the top option, and the lowest answers.
        The bar&rsquo;s full length is how much the dimension can contribute under your profile; the filled part is what it
        contributes to the weighted average of {output.scoreArithmetic}.
      </p>
      <ul className="space-y-3" data-testid="dimension-cards">
        {output.dimensions.map((d) => {
          const a = maturity.assessments.find((x) => x.dimensionId === d.id);
          const tip = `${dimensionName(d.id)}: scored ${d.normalized}/100 (raw ${d.raw}/20), weight ${d.weight}. `
            + `Contributes ${d.contribution.toFixed(1)} of ${d.weight} possible points `
            + `(${(d.contributionShare * 100).toFixed(1)}% of the weighted average).`;
          return (
            <li key={d.id} className="rounded-lg border border-line p-4" data-testid={`dimension-card-${d.id}`}>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="min-w-0 text-sm font-semibold text-ink">
                  <span className="mr-2 font-mono text-xs font-normal text-ink-3">{d.id}</span>{dimensionName(d.id)}
                </h3>
                <p className="shrink-0 text-sm tabular-nums text-ink-2"><span className="font-semibold text-ink">{d.normalized}</span>/100</p>
              </div>
              <p className="mt-1 text-sm font-medium text-ink" data-testid="dimension-level">{a?.level}</p>
              {a?.cap != null && (
                <p className="mt-1 flex gap-2 text-sm text-ink-2" data-testid="dimension-cap">
                  <StatusIcon tone="serious" /><span>{a.cap}</span>
                </p>
              )}
              {a !== undefined && (
                <div className="mt-2 space-y-1">
                  <Notes title="Strengths" empty={NO_STRENGTHS} notes={a.strengths} testId="dimension-strengths" />
                  <Notes title="Gaps" empty={NO_GAPS} notes={a.gaps} testId="dimension-gaps" />
                </div>
              )}
              <div className="mt-3 flex items-center gap-3" title={tip}>
                <div className="h-2.5 flex-1">
                  <div className="relative h-2.5 rounded-[4px] bg-accent-track" style={{ width: `${(d.weight / maxWeight) * 100}%` }}>
                    <div className="absolute inset-y-0 left-0 rounded-[4px] bg-accent" style={{ width: `${d.weight === 0 ? 0 : (d.contribution / d.weight) * 100}%` }} />
                  </div>
                </div>
                <p className="w-36 shrink-0 text-right text-xs tabular-nums text-ink-2">
                  {d.contribution.toFixed(1)} of {d.weight} pts · weight {d.weight}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
