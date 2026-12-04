/**
 * v1.4 — the Level 4 fix plan's answer changes, as a pure function of the answers.
 *
 * This is the move selection the improvement path shows, split out so the fix-first ranking
 * (computeSensitivity, called inside computeReadiness) can use the same moves without calling
 * computeReadiness itself. For one dimension:
 *   1. Every question below the Level 4 minimum (2) is raised to its first option at or above
 *      2, in question order, so no question caps the level.
 *   2. Then, until the dimension reaches SENSITIVITY_TARGET (75 = 15/20, the Level 4 points
 *      threshold), repeatedly take one-option steps up among its questions: the largest step
 *      while the target is out of reach in one move, then the smallest step that reaches it, so
 *      the plan stops as close to the target as whole options allow (ties in question order).
 *
 * Only that dimension's answers change. Pure, like the rest of the engine.
 */
import { SENSITIVITY_TARGET } from '../data/bands';
import { MAX_DIMENSION_RAW, questionsByDimension } from '../data/questionBank';
import type { DimensionId, OptionPoints, QuestionId, RubricAnswers } from '../data/types';
import { dimensionMaturity, IMPROVEMENT_TARGET_LEVEL, questionMinimum } from './maturity';

export interface FixPlanMoves {
  /** The answers once every change is made; only the dimension's own questions differ. */
  readonly answers: RubricAnswers;
  /** One entry per changed question, in the order each was last raised (the last one reaches the target). */
  readonly sequence: readonly QuestionId[];
}

/** Whether a dimension gets a fix plan: its level, after the minimum check, is below Level 4. */
export function isFixPlanCandidate(answers: RubricAnswers, dimensionId: DimensionId): boolean {
  return dimensionMaturity(answers, dimensionId).level < IMPROVEMENT_TARGET_LEVEL;
}

export function fixPlanAnswers(answers: RubricAnswers, dimensionId: DimensionId, target: number = SENSITIVITY_TARGET): FixPlanMoves {
  const questions = questionsByDimension[dimensionId];
  const rawPerPoint = 100 / MAX_DIMENSION_RAW;
  const dimensionOf = (a: RubricAnswers): number => questions.reduce((sum, q) => sum + a[q.id], 0) * rawPerPoint;

  // 1. Raise every question below the Level 4 minimum to its first option at or above it.
  const minimum = questionMinimum(IMPROVEMENT_TARGET_LEVEL);
  let next: RubricAnswers = answers;
  const order: QuestionId[] = [];
  for (const q of questions) {
    if (next[q.id] >= minimum) continue;
    const option = q.options.find((o) => o.points >= minimum);
    if (option === undefined) continue;
    next = { ...next, [q.id]: option.points };
    order.push(q.id);
  }

  // 2. Then the largest one-option step while the target is out of reach in one move,
  //    then the smallest step that reaches it.
  while (dimensionOf(next) < target) {
    const current = next;
    const moves = questions.flatMap((q) => {
      const option = q.options.find((o) => o.points > current[q.id]);
      return option === undefined ? [] : [{ id: q.id, points: option.points, gain: option.points - current[q.id] }];
    });
    if (moves.length === 0) break;
    const needed = (target - dimensionOf(current)) / rawPerPoint;
    const reaching = moves.filter((m) => m.gain >= needed);
    const best = reaching.length > 0
      ? reaching.reduce((a, b) => (b.gain < a.gain ? b : a))
      : moves.reduce((a, b) => (b.gain > a.gain ? b : a));
    next = { ...current, [best.id]: best.points as OptionPoints };
    order.push(best.id);
  }

  // A question raised twice reads as one change, placed where it was last raised.
  return { answers: next, sequence: order.filter((id, i) => order.lastIndexOf(id) === i) };
}
