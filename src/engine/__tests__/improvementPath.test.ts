import { describe, expect, it } from 'vitest';
import { SENSITIVITY_TARGET } from '../../data/bands';
import { calibrationPersonas } from '../../data/calibrationPersonas';
import { questionsByDimension } from '../../data/questionBank';
import type { ReadinessInput } from '../../data/types';
import { computeReadiness, dimensionMaturity, fixPlanAnswers, improvementPath, isFixPlanCandidate } from '..';

const persona = (id: string): ReadinessInput => {
  const p = calibrationPersonas.find((x) => x.id === id);
  if (p === undefined) throw new Error(id);
  return p.input;
};

describe('v1.3 improvementPath — the prerequisite as answer changes', () => {
  it('for every persona and every dimension below adequate (75): reaches Level 4, only through that dimension, with engine numbers', () => {
    for (const p of calibrationPersonas) {
      const start = computeReadiness(p.input);
      for (const d of start.dimensions.filter((x) => x.normalized < SENSITIVITY_TARGET)) {
        const path = improvementPath(p.input, d.id);
        expect(path.reachesTarget, `${p.id} ${d.id}`).toBe(true);
        expect(path.dimensionBefore).toBe(d.normalized);
        expect(path.headlineBefore).toBe(start.scoreGeometric);
        const ids = new Set(questionsByDimension[d.id].map((q) => q.id));
        let prev = d.normalized;
        for (const s of path.steps) {
          expect(ids.has(s.questionId), `${p.id} ${s.questionId}`).toBe(true);
          expect(s.dimensionAfter).toBeGreaterThan(prev);
          prev = s.dimensionAfter;
        }
        expect(prev).toBeGreaterThanOrEqual(SENSITIVITY_TARGET);
        expect(path.levelAfter, `${p.id} ${d.id}`).toBe(4);
        // Stops as soon as Level 4 is reached: without the last step the dimension is still below it.
        const beforeLast = path.steps.length > 1 ? path.steps[path.steps.length - 2]?.levelAfter ?? 0 : path.levelBefore;
        expect(beforeLast).toBeLessThan(4);
      }
    }
  });

  it('median manufacturer, D1: three answer changes, landing exactly on adequate, matching the sensitivity delta', () => {
    const input = persona('median');
    const out = computeReadiness(input);
    const path = improvementPath(input, 'D1');
    // v1.4: Q1.4 (1, below the Level 4 minimum of 2) is raised first, to its first option >= 2;
    // then the largest step (Q1.2, +3) and the smallest that reaches 75 (Q1.1, +1).
    expect(path.steps.map((s) => s.questionId)).toEqual(['1.4', '1.2', '1.1']);
    expect(path.steps[0]?.toLabel).toBe('Periodic manual review');
    expect([path.levelBefore, path.levelAfter]).toEqual([2, 4]);
    const last = path.steps[path.steps.length - 1];
    expect(last?.dimensionAfter).toBe(SENSITIVITY_TARGET);
    const delta = out.sensitivity.find((s) => s.dimensionId === 'D1')?.delta ?? NaN;
    expect(last?.headlineAfter).toBe(out.scoreGeometric + delta);
  });

  it('starts from the current answer label and merges repeated steps on one question', () => {
    const path = improvementPath(persona('foundational'), 'D1');
    const q12 = path.steps.filter((s) => s.questionId === '1.2');
    expect(q12).toHaveLength(1);
    expect(q12[0]?.fromLabel).toBe('No, teams keep separate versions');
    expect(q12[0]?.toLabel).toBe('Yes, documented and enforced');
    // Leaving "no single source of truth" clears the entity-resolution gates.
    expect(q12[0]?.gatesCleared).toEqual(expect.arrayContaining(['G-U2', 'G-R2']));
  });

  it('v1.4: the fix-first gain comes from the fix plan: path end = headline + delta, for every persona and every dimension below Level 4', () => {
    const median = persona('median');
    const capped = { ...median, rubricAnswers: { ...median.rubricAnswers, '1.1': 5, '1.2': 5, '1.3': 5, '1.4': 0 } } as const;
    for (const input of [...calibrationPersonas.map((p) => p.input), capped]) {
      const out = computeReadiness(input);
      for (const s of out.sensitivity) {
        const candidate = dimensionMaturity(input.rubricAnswers, s.dimensionId).level < 4;
        expect(isFixPlanCandidate(input.rubricAnswers, s.dimensionId)).toBe(candidate);
        if (!candidate) { expect(s.delta).toBe(0); continue; }
        const path = improvementPath(input, s.dimensionId);
        expect(path.steps.at(-1)?.headlineAfter ?? out.scoreGeometric).toBe(out.scoreGeometric + s.delta);
      }
    }
    // The capped D1 (5,5,5,0 = 75) now ranks: Q1.4 0 -> 3 lands on 90.
    const d1 = computeReadiness(capped).sensitivity.find((s) => s.dimensionId === 'D1');
    expect(d1?.delta).toBeGreaterThan(0);
    expect(fixPlanAnswers(capped.rubricAnswers, 'D1').sequence).toEqual(['1.4']);
  });

  it('a dimension already at adequate needs no steps', () => {
    const path = improvementPath(persona('strong'), 'D3');
    expect(path.steps).toEqual([]);
    expect(path.reachesTarget).toBe(true);
    expect(path.levelAfter).toBe(path.levelBefore);
  });
});
