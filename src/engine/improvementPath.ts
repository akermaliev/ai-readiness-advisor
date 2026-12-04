/**
 * v1.3 — the prerequisite as a checklist, computed from the company's own answers.
 *
 * The roadmap's first step ("close this gap") names a dimension. This module turns it into
 * concrete answer changes that bring that dimension to maturity Level 4 (v1.4). The changes
 * are chosen by fixPlanAnswers (fixPlan.ts), the same pure selection the fix-first ranking
 * uses, so the path's last headline always equals the ranking's "headline + gain".
 * A question raised more than once is shown as one change.
 * After each step the whole assessment is
 * recomputed with computeReadiness, so every number shown is a real engine output, and the
 * gates that stop firing are listed.
 *
 * It is one way to get there, not the only one: the fewest answer changes, each the smallest
 * step up on its question. No model involved. Pure, like the rest of the engine.
 */
import { SENSITIVITY_TARGET } from '../data/bands';
import { questionsByDimension } from '../data/questionBank';
import type { DimensionId, GateId, QuestionId, ReadinessInput, RubricAnswers, ScoringOutput } from '../data/types';
import { fixPlanAnswers } from './fixPlan';
import { dimensionMaturity, IMPROVEMENT_TARGET_LEVEL, type MaturityLevel } from './maturity';
import { computeReadiness } from './readiness';

export interface ImprovementStep {
  readonly questionId: QuestionId;
  readonly question: string;
  readonly fromLabel: string;
  readonly toLabel: string;
  /** The dimension's normalized score once this step and every earlier one is taken. */
  readonly dimensionAfter: number;
  /** The headline (integer) once this step and every earlier one is taken. */
  readonly headlineAfter: number;
  /** Gates that fired before this step and no longer fire after it. */
  readonly gatesCleared: readonly GateId[];
  /** v1.4: the dimension's maturity level (after the minimum check) once this step and every earlier one is taken. */
  readonly levelAfter: MaturityLevel;
}

export interface ImprovementPath {
  readonly dimensionId: DimensionId;
  readonly dimensionBefore: number;
  readonly headlineBefore: number;
  readonly target: number;
  /** v1.4: the maturity level shown before any step. */
  readonly levelBefore: MaturityLevel;
  /** v1.4: the maturity level the path aims for (4). */
  readonly targetLevel: MaturityLevel;
  /** v1.4: the maturity level shown once every step is taken. */
  readonly levelAfter: MaturityLevel;
  readonly steps: readonly ImprovementStep[];
  /** True when the path ends at or above both the target score and the target level. */
  readonly reachesTarget: boolean;
}

const normalizedOf = (o: ScoringOutput, id: DimensionId): number => o.dimensions.find((d) => d.id === id)?.normalized ?? 0;
const firing = (o: ScoringOutput): ReadonlySet<GateId> => new Set(o.gates.filter((g) => g.status !== 'passed').map((g) => g.id));

export function improvementPath(input: ReadinessInput, dimensionId: DimensionId, target: number = SENSITIVITY_TARGET): ImprovementPath {
  const start = computeReadiness(input);
  // 1. The answer changes: the same pure selection the fix-first ranking uses.
  const { answers, sequence } = fixPlanAnswers(input.rubricAnswers, dimensionId, target);

  // 2. Apply them one at a time, recomputing the whole assessment after each, for display.
  let current = start;
  let applied: RubricAnswers = input.rubricAnswers;
  let levelAfter = dimensionMaturity(applied, dimensionId).level;
  const levelBefore = levelAfter;
  const steps: ImprovementStep[] = sequence.map((id) => {
    const q = questionsByDimension[dimensionId].find((x) => x.id === id);
    const from = q?.options.find((o) => o.points === applied[id]);
    const to = q?.options.find((o) => o.points === answers[id]);
    applied = { ...applied, [id]: answers[id] };
    const after = computeReadiness({ ...input, rubricAnswers: applied });
    const still = firing(after);
    levelAfter = dimensionMaturity(applied, dimensionId).level;
    const step: ImprovementStep = {
      questionId: id, question: q?.prompt ?? '', fromLabel: from?.label ?? '', toLabel: to?.label ?? '',
      dimensionAfter: normalizedOf(after, dimensionId), headlineAfter: after.scoreGeometric,
      gatesCleared: [...firing(current)].filter((g) => !still.has(g)),
      levelAfter,
    };
    current = after;
    return step;
  });

  return {
    dimensionId, dimensionBefore: normalizedOf(start, dimensionId), headlineBefore: start.scoreGeometric, target,
    levelBefore, targetLevel: IMPROVEMENT_TARGET_LEVEL, levelAfter, steps,
    reachesTarget: normalizedOf(current, dimensionId) >= target && levelAfter >= IMPROVEMENT_TARGET_LEVEL,
  };
}
