import { describe, expect, it } from 'vitest';
import type { ReadinessInput, ScoringOutput } from '../../data/types';
import { computeReadiness } from '../readiness';
import { mapDimensions } from '../dimensions';
import { ALL_ZEROS, answers, maxAnswersExcept } from './helpers';

describe('computeReadiness — full hand-computed output', () => {
  /*
   * The C4 counterexample from the spec review: healthcare (v1.4 weights 23 13 9 27 9 9 10),
   * 50-250, every answer at its top option except Q6.4 = 0, so D6 raw = 15 (75) and every
   * other dimension is 100.
   *   S_geom  = 100 x 0.75^0.09 = 97.44 -> 97        (band 5, Mature)
   *   S_arith = (23+13+9+27+9+10)x100 + 9x75 = 9775 / 100 = 97.75 -> 98
   *   gap     = 98 - 97 = 1 -> balanced
   *   sigma   = deviations 25/7 (x6) and -150/7: sqrt((26250/49) / 7) = 8.75 -> 8.7, range 25
   *   shortfall: only D6 is short: 9 x 25 / 100 = 2.25 -> 2.3
   *   contribution D6 = 6.75 -> 6.8; shares over 97.75
   *   sensitivity (v1.4): D6 = 5,5,5,0 is 75 but Q6.4 = 0 caps it at Level 2, so it gets the
   *     Level 4 fix plan: Q6.4 0 -> 2 (its first option >= 2), D6 = 17/20 = 85,
   *     100 x 0.85^0.09 = 98.55 -> 99, delta 99 - 97 = 2. The rest are Level 5: 0, ordered by
   *     weight 27,23,13,10,9,9 then D-order
   *   cross-profile: 100 x 0.75^(w_D6/100): tech (w 14) 96.05 -> 96, others (w 9) -> 97
   *   C4 fires on band Mature even though D6 < 80 (spec ruling 3)
   */
  const input: ReadinessInput = {
    rubricAnswers: maxAnswersExcept({ '6.4': 0 }),
    industry: 'healthcare',
    sizeBand: '50-250',
    impactAssessment: 'completed',
  };
  const expected: ScoringOutput = {
    industry: 'healthcare',
    sizeBand: '50-250',
    profileWeights: { D1: 23, D2: 13, D3: 9, D4: 27, D5: 9, D6: 9, D7: 10 },
    dimensions: [
      { id: 'D1', raw: 20, normalized: 100, weight: 23, contribution: 23, contributionShare: 0.235 },
      { id: 'D2', raw: 20, normalized: 100, weight: 13, contribution: 13, contributionShare: 0.133 },
      { id: 'D3', raw: 20, normalized: 100, weight: 9, contribution: 9, contributionShare: 0.092 },
      { id: 'D4', raw: 20, normalized: 100, weight: 27, contribution: 27, contributionShare: 0.276 },
      { id: 'D5', raw: 20, normalized: 100, weight: 9, contribution: 9, contributionShare: 0.092 },
      { id: 'D6', raw: 15, normalized: 75, weight: 9, contribution: 6.8, contributionShare: 0.069 },
      { id: 'D7', raw: 20, normalized: 100, weight: 10, contribution: 10, contributionShare: 0.102 },
    ],
    scoreGeometric: 97,
    scoreArithmetic: 98,
    compensationGap: 1,
    compensationBand: 'balanced',
    dispersion: { sigma: 8.7, range: 25, unbalanced: false },
    bottleneck: { dimensionId: 'D6', weightedShortfall: 2.3 },
    sensitivity: [
      { dimensionId: 'D6', delta: 2 },
      { dimensionId: 'D4', delta: 0 }, { dimensionId: 'D1', delta: 0 }, { dimensionId: 'D2', delta: 0 },
      { dimensionId: 'D7', delta: 0 }, { dimensionId: 'D3', delta: 0 }, { dimensionId: 'D5', delta: 0 },
    ],
    crossProfile: [
      { industry: 'tech-saas', score: 96 },
      { industry: 'healthcare', score: 97 },
      { industry: 'financial', score: 97 },
      { industry: 'retail-ecommerce', score: 97 },
      { industry: 'manufacturing-logistics', score: 97 },
    ],
    band: { label: 'Mature', lower: 81, upper: 100 },
    gates: [
      { id: 'G-U1', status: 'passed', condition: expect.any(String) as string, affectedCategories: ['retrieval-over-internal-content'], unblockCondition: expect.any(String) as string },
      { id: 'G-U2', status: 'passed', condition: expect.any(String) as string, affectedCategories: ['entity-resolution'], unblockCondition: expect.any(String) as string },
      { id: 'G-U3', status: 'passed', condition: expect.any(String) as string, affectedCategories: 'all', unblockCondition: expect.any(String) as string },
      { id: 'G-U4', status: 'passed', condition: expect.any(String) as string, affectedCategories: 'all', unblockCondition: expect.any(String) as string },
      { id: 'G-U5', status: 'passed', condition: expect.any(String) as string, affectedCategories: 'all', unblockCondition: expect.any(String) as string },
      { id: 'G-H1', status: 'passed', condition: expect.any(String) as string, affectedCategories: ['phi-touching'], unblockCondition: expect.any(String) as string },
      { id: 'G-H2', status: 'passed', condition: expect.any(String) as string, affectedCategories: ['clinical-decision'], unblockCondition: expect.any(String) as string },
      { id: 'G-H3', status: 'passed', condition: expect.any(String) as string, affectedCategories: 'all', unblockCondition: expect.any(String) as string },
    ],
    confidenceFlags: [
      { id: 'C4', description: 'Uniformly high self-assessment; the pattern the calibration data says is rare' },
    ],
  };

  it('matches the hand-computed ScoringOutput exactly', () => {
    expect(computeReadiness(input)).toEqual(expected);
  });

  it('emits keys in the methodology\'s output-object order, sizeBand right after industry', () => {
    expect(Object.keys(computeReadiness(input))).toEqual([
      'industry', 'sizeBand', 'profileWeights', 'dimensions', 'scoreGeometric', 'scoreArithmetic',
      'compensationGap', 'compensationBand', 'dispersion', 'bottleneck', 'sensitivity', 'crossProfile',
      'band', 'gates', 'confidenceFlags',
    ]);
  });

  it('is deterministic: identical input -> byte-identical output', () => {
    expect(JSON.stringify(computeReadiness(input))).toBe(JSON.stringify(computeReadiness(input)));
  });

  it('does not mutate its input', () => {
    const frozen = Object.freeze({ ...input, rubricAnswers: Object.freeze({ ...input.rubricAnswers }) });
    expect(() => computeReadiness(frozen)).not.toThrow();
  });
});

describe('computeReadiness — edges', () => {
  const zero: ReadinessInput = {
    rubricAnswers: answers(mapDimensions(() => ALL_ZEROS)),
    industry: 'tech-saas',
    sizeBand: '50-250',
    impactAssessment: 'no',
  };

  it('all-zero company: S_geom floors to 1, S_arith is 0, and the gap clamps to 0 (never negative)', () => {
    const out = computeReadiness(zero);
    expect(out.scoreGeometric).toBe(1);
    expect(out.scoreArithmetic).toBe(0);
    expect(out.compensationGap).toBe(0);
    expect(out.compensationBand).toBe('balanced');
    expect(out.band.label).toBe('Foundational');
    expect(out.dimensions.every((d) => d.contributionShare === 0)).toBe(true);
  });

  it('all-zero company: blocks retrieval and entity-resolution, warns on process, maintainer and missing impact assessment', () => {
    const statuses = Object.fromEntries(computeReadiness(zero).gates.map((g) => [g.id, g.status]));
    expect(statuses).toEqual({
      'G-U1': 'blocked', 'G-U2': 'blocked', 'G-U3': 'warned-severe', 'G-U4': 'warned-severe', 'G-U5': 'warned-severe',
    });
  });

  it('rejects an impact-assessment value that is not one of its options', () => {
    const bad = { ...zero, impactAssessment: 'maybe' } as unknown as ReadinessInput;
    expect(() => computeReadiness(bad)).toThrow(/impactAssessment: maybe/);
  });

  it('the impact-assessment answer never changes the score (issue 9: unscored)', () => {
    const scored = (ia: ReadinessInput['impactAssessment']) => {
      const { gates: _g, confidenceFlags: _c, ...rest } = computeReadiness({ ...zero, impactAssessment: ia });
      return JSON.stringify(rest);
    };
    expect(new Set((['no-personal-data', 'no', 'in-progress', 'completed'] as const).map(scored)).size).toBe(1);
  });

  it('all-zero company: the largest shortfall is the heaviest dimension (tech D2, 23 x 100 / 100)', () => {
    expect(computeReadiness(zero).bottleneck).toEqual({ dimensionId: 'D2', weightedShortfall: 23 });
  });

  it('sensitivity deltas add up on screen: headline + delta = the counterfactual headline', () => {
    const out = computeReadiness({ ...zero, rubricAnswers: maxAnswersExcept({ '2.1': 0, '2.2': 0, '2.3': 1, '2.4': 0 }) });
    // D2 raw 1 -> 5; tech weights. D2's Level 4 fix plan lands on 75: 75^0.23 x 100^0.77 = 93.60 -> 94.
    expect(out.sensitivity[0]).toEqual({ dimensionId: 'D2', delta: 94 - out.scoreGeometric });
  });

  it('rejects a value that is not one of the question\'s options (Q1.2 has no 3)', () => {
    expect(() => computeReadiness({ ...zero, rubricAnswers: { ...zero.rubricAnswers, '1.2': 3 } }))
      .toThrow(/Q1\.2: 3 is not one of its option values \(0, 2, 5\)/);
  });

  it('rejects unknown question ids', () => {
    const extra = { ...zero.rubricAnswers, '8.1': 0 } as unknown as ReadinessInput['rubricAnswers'];
    expect(() => computeReadiness({ ...zero, rubricAnswers: extra })).toThrow(/Unknown question id: 8\.1/);
  });
});
