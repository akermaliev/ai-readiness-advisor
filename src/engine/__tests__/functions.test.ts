/**
 * One or more hand-computed cases per Stage 2 function. Expected values come from closed
 * forms (e.g. 25^0.25 x 100^0.75 = sqrt(5000)), never from re-running the engine's code path.
 */
import { describe, expect, it } from 'vitest';
import { assignBand, assignCompensationBand } from '../banding';
import { runConsistencyChecks } from '../consistency';
import { blockedCategories, evaluateGates } from '../gateEvaluation';
import {
  computeArithmetic, computeBottleneck, computeContribution, computeCrossProfile, computeDispersion,
  computeGeometric, computeSensitivity, normalizeDimension, rawDimensionScores,
} from '../scores';
import { resolveWeights } from '../weights';
import { ALL_FIVES, answers, maxAnswersExcept, scores } from './helpers';

const TECH = resolveWeights('tech-saas', '50-250');        // 18 23 14 9 14 14 8
const HEALTH = resolveWeights('healthcare', '50-250');     // 23 13 9 27 9 9 10
const FIN = resolveWeights('financial', '50-250');         // 18 14 14 28 9 9 8

describe('resolveWeights', () => {
  it('adds the size delta to the base profile', () => {
    expect(resolveWeights('healthcare', 'lt-50')).toEqual({ D1: 23, D2: 10, D3: 9, D4: 25, D5: 12, D6: 11, D7: 10 });
    expect(resolveWeights('tech-saas', '1000-2000')).toEqual({ D1: 18, D2: 27, D3: 14, D4: 13, D5: 10, D6: 10, D7: 8 });
  });
  it('returns the base profile unchanged at the anchor band', () => {
    expect(HEALTH).toEqual({ D1: 23, D2: 13, D3: 9, D4: 27, D5: 9, D6: 9, D7: 10 });
  });
  it('rejects an unknown industry at runtime', () => {
    expect(() => resolveWeights('aerospace' as never, '50-250')).toThrow(RangeError);
  });
});

describe('normalizeDimension / rawDimensionScores', () => {
  it('maps raw 0-20 onto 0-100 exactly', () => {
    expect([0, 7, 13, 20].map(normalizeDimension)).toEqual([0, 35, 65, 100]);
  });
  it('sums each dimension\'s four answers', () => {
    const a = answers({ D1: [2, 2, 2, 1], D2: [1, 5, 0, 0], D3: [1, 2, 1, 2], D4: [0, 3, 0, 0], D5: [1, 2, 0, 0], D6: [2, 0, 1, 0], D7: [0, 1, 1, 2] });
    expect(rawDimensionScores(a)).toEqual({ D1: 7, D2: 6, D3: 6, D4: 3, D5: 3, D6: 3, D7: 4 });
  });
});

describe('computeArithmetic', () => {
  it('is the weighted mean: healthcare, d = 80/60/40/100/20/50/69 -> 18.4+7.8+3.6+27+1.8+4.5+6.9 = 70', () => {
    expect(computeArithmetic(scores(80, 60, 40, 100, 20, 50, 69), HEALTH)).toBe(70);
  });
});

describe('computeGeometric', () => {
  it('equals the common value when every dimension is equal', () => {
    expect(computeGeometric(scores(70, 70, 70, 70, 70, 70, 70), TECH)).toBeCloseTo(70, 10);
  });
  it('tech, D2 = 25, rest 100 -> 25^0.23 x 100^0.77 = 72.84', () => {
    expect(computeGeometric(scores(100, 25, 100, 100, 100, 100, 100), TECH)).toBeCloseTo(25 ** 0.23 * 100 ** 0.77, 10);
  });
  it('floors a zeroed dimension at 1 instead of collapsing to 0: 1^0.18 x 100^0.82 = 10^1.64', () => {
    const s = computeGeometric(scores(0, 100, 100, 100, 100, 100, 100), TECH);
    expect(s).toBeCloseTo(10 ** 1.64, 10); // 43.65
    expect(s).toBeGreaterThan(0);
  });
});

describe('computeContribution', () => {
  it('decomposes S_arith = 70 into 18.4/7.8/3.6/27/1.8/4.5/6.9 with shares over 70', () => {
    const c = computeContribution(scores(80, 60, 40, 100, 20, 50, 69), HEALTH);
    expect([c.D1, c.D2, c.D3, c.D4, c.D5, c.D6, c.D7].map((x) => x.contribution)).toEqual([18.4, 7.8, 3.6, 27, 1.8, 4.5, 6.9]);
    expect(c.D4.contributionShare).toBeCloseTo(27 / 70, 12);
    expect(c.D5.contributionShare).toBeCloseTo(1.8 / 70, 12);
  });
  it('reports a share of 0, not NaN, when S_arith is 0', () => {
    const c = computeContribution(scores(0, 0, 0, 0, 0, 0, 0), HEALTH);
    expect(c.D1.contributionShare).toBe(0);
  });
});

describe('computeDispersion', () => {
  it('the doc\'s example [95,95,90,30,35,75] plus D7 at the mean (70): squares sum 4500, variance 4500/7, sigma 25.4, range 65', () => {
    expect(computeDispersion(scores(95, 95, 90, 30, 35, 75, 70))).toEqual({ sigma: 25.4, range: 65, unbalanced: true });
  });
  it('flat profile is balanced', () => {
    expect(computeDispersion(scores(70, 70, 70, 70, 70, 70, 70))).toEqual({ sigma: 0, range: 0, unbalanced: false });
  });
  it('sigma exactly 20 is not unbalanced (the rule is sigma > 20): mean 60, deviations +-30, +-20, +-10, 0', () => {
    expect(computeDispersion(scores(90, 30, 80, 40, 70, 50, 60))).toEqual({ sigma: 20, range: 60, unbalanced: false });
  });
});

describe('computeBottleneck (largest weighted shortfall)', () => {
  it('healthcare, D4 and D6 both at 40: D4 = 27x60/100 = 16.2 beats D6 = 9x60/100 = 5.4', () => {
    expect(computeBottleneck(scores(100, 100, 100, 40, 100, 40, 100), HEALTH)).toEqual({ dimensionId: 'D4', weightedShortfall: 16.2 });
  });
  it('breaks an exact tie by descending weight: financial D1 = 16 (18x84) vs D4 = 46 (28x54), both 15.12 -> D4', () => {
    expect(computeBottleneck(scores(16, 100, 100, 46, 100, 100, 100), FIN)).toEqual({ dimensionId: 'D4', weightedShortfall: 15.1 });
  });
});

describe('computeSensitivity (v1.4: gain from the Level 4 fix plan)', () => {
  const sens = (a: ReturnType<typeof answers>, w: typeof TECH) => {
    const raw = rawDimensionScores(a);
    const d = scores(...(['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'] as const).map((id) => normalizeDimension(raw[id])) as [number, number, number, number, number, number, number]);
    return computeSensitivity(d, w, a);
  };
  it('tech, D2 = 1,2,0,2 (25): the fix plan lands on 75, gain (75^0.23 - 25^0.23) x 100^0.77 = 20.76; the rest are Level 5', () => {
    // Q2.1 1->3 and Q2.3 0->3 (minimum 2), then Q2.1 3->5, Q2.2 2->4, Q2.2 4->5: 5,5,3,2 = 15/20.
    const s = sens(answers({ D1: ALL_FIVES, D2: [1, 2, 0, 2], D3: ALL_FIVES, D4: ALL_FIVES, D5: ALL_FIVES, D6: ALL_FIVES, D7: ALL_FIVES }), TECH);
    expect(s[0]?.dimensionId).toBe('D2');
    expect(s[0]?.delta).toBeCloseTo(75 ** 0.23 * 100 ** 0.77 - 25 ** 0.23 * 100 ** 0.77, 10);
    // Zero-delta dimensions ranked by descending weight (18, 14, 14, 14, 9, 8), then D-order.
    expect(s.map((x) => x.dimensionId)).toEqual(['D2', 'D1', 'D3', 'D5', 'D6', 'D4', 'D7']);
    expect(s.slice(1).every((x) => x.delta === 0)).toBe(true);
  });
  it('a dimension at Level 4 has delta exactly 0, never negative', () => {
    // D1 = 5,5,4,3: 17/20 (85), every answer >= 2, so Level 4.
    const s = sens(answers({ D1: [5, 5, 4, 3], D2: ALL_FIVES, D3: ALL_FIVES, D4: ALL_FIVES, D5: ALL_FIVES, D6: ALL_FIVES, D7: ALL_FIVES }), TECH);
    expect(s.every((x) => x.delta === 0)).toBe(true);
  });
  it('a dimension at 75 that one answer caps below Level 4 is a candidate: 5,5,5,0 -> 5,5,5,3 (90)', () => {
    // 15/20 is Level 4 by points, but Q1.4 = 0 caps it at Level 2. The plan raises Q1.4 to 3,
    // its first option at or above 2, which lands on 18/20 = 90.
    const s = sens(answers({ D1: [5, 5, 5, 0], D2: ALL_FIVES, D3: ALL_FIVES, D4: ALL_FIVES, D5: ALL_FIVES, D6: ALL_FIVES, D7: ALL_FIVES }), TECH);
    expect(s[0]?.dimensionId).toBe('D1');
    expect(s[0]?.delta).toBeCloseTo(90 ** 0.18 * 100 ** 0.82 - 75 ** 0.18 * 100 ** 0.82, 10);
    expect(s.slice(1).every((x) => x.delta === 0)).toBe(true);
  });
  it('can disagree with the bottleneck, by design (spec ruling 1)', () => {
    // Financial, D1 = 2,2,2,0 (30) and D4 = 3,4,2,2 (55): identical weighted shortfall (12.6
    // each, so the bottleneck tie-break picks the heavier D4), but under the geometric headline
    // the weak, lightly weighted D1 is the better move. Both fix plans land on 75.
    const s = sens(answers({ D1: [2, 2, 2, 0], D2: ALL_FIVES, D3: ALL_FIVES, D4: [3, 4, 2, 2], D5: ALL_FIVES, D6: ALL_FIVES, D7: ALL_FIVES }), FIN);
    const base = 30 ** 0.18 * 55 ** 0.28 * 100 ** 0.54;
    expect(s[0]?.dimensionId).toBe('D1');
    expect(s[0]?.delta).toBeCloseTo(75 ** 0.18 * 55 ** 0.28 * 100 ** 0.54 - base, 10);  // ~6.6
    expect(s[1]?.dimensionId).toBe('D4');
    expect(s[1]?.delta).toBeCloseTo(30 ** 0.18 * 75 ** 0.28 * 100 ** 0.54 - base, 10);  // ~3.4
    expect(computeBottleneck(scores(30, 100, 100, 55, 100, 100, 100), FIN).dimensionId).toBe('D4');
  });
});

describe('computeCrossProfile', () => {
  it('D4 = 20, rest 100, at the anchor: score = 100 x 0.2^(w_D4 / 100) per industry', () => {
    const cp = computeCrossProfile(scores(100, 100, 100, 20, 100, 100, 100), '50-250');
    const expected = { 'tech-saas': 9, healthcare: 27, financial: 28, 'retail-ecommerce': 13, 'manufacturing-logistics': 9 };
    expect(cp.map((c) => c.industry)).toEqual(Object.keys(expected));
    for (const c of cp) expect(c.score).toBeCloseTo(100 * 0.2 ** (expected[c.industry] / 100), 10);
  });
  it('holds the size band fixed: tech at 1000-2000 uses D4 = 9 + 4 = 13', () => {
    const cp = computeCrossProfile(scores(100, 100, 100, 20, 100, 100, 100), '1000-2000');
    expect(cp.find((c) => c.industry === 'tech-saas')?.score).toBeCloseTo(100 * 0.2 ** 0.13, 10);
  });
});

describe('evaluateGates', () => {
  const a = maxAnswersExcept({ '3.1': 0, '4.1': 1, '4.2': 3, '4.3': 0 });
  const DONE = { impactAssessment: 'completed' } as const;
  it('returns universal + healthcare gates only, each with a status', () => {
    const r = evaluateGates(a, 'healthcare', DONE);
    expect(r.map((g) => [g.id, g.status])).toEqual([
      ['G-U1', 'passed'], ['G-U2', 'passed'], ['G-U3', 'warned-severe'], ['G-U4', 'passed'], ['G-U5', 'passed'],
      ['G-H1', 'blocked'], ['G-H2', 'passed'], ['G-H3', 'warned'],
    ]);
  });
  it('spec ruling 6: "minimal sensitive data" (Q4.2 = 4) fires G-H1 and G-F3; "none" (5) does not', () => {
    const minimal = maxAnswersExcept({ '4.1': 1, '4.2': 4 });
    const none = maxAnswersExcept({ '4.1': 1, '4.2': 5 });
    const status = (ans: typeof a, ind: 'healthcare' | 'financial', id: string) => evaluateGates(ans, ind, DONE).find((g) => g.id === id)?.status;
    expect(status(minimal, 'healthcare', 'G-H1')).toBe('blocked');
    expect(status(minimal, 'financial', 'G-F3')).toBe('warned-severe');
    expect(status(none, 'healthcare', 'G-H1')).toBe('passed');
    expect(status(none, 'financial', 'G-F3')).toBe('passed');
  });
  it('G-U5 (issue 9): sensitive data and no completed impact assessment -> severe warning, in every industry', () => {
    const sensitive = maxAnswersExcept({ '4.2': 3 });
    const g = (ans: typeof a, ia: 'no-personal-data' | 'no' | 'in-progress' | 'completed') =>
      evaluateGates(ans, 'retail-ecommerce', { impactAssessment: ia }).find((x) => x.id === 'G-U5');
    expect(g(sensitive, 'no')?.status).toBe('warned-severe');
    expect(g(sensitive, 'in-progress')?.status).toBe('warned-severe');
    expect(g(sensitive, 'completed')?.status).toBe('passed');
    expect(g(sensitive, 'no-personal-data')?.status).toBe('passed');
    expect(g(maxAnswersExcept({ '4.2': 4 }), 'no')?.status).toBe('warned-severe'); // ruling 6 applies here too
    expect(g(maxAnswersExcept({ '4.2': 5 }), 'no')?.status).toBe('passed');        // no sensitive data
    expect(g(sensitive, 'no')?.affectedCategories).toBe('all');
  });
  it('reports global scope as "all" and category scope as its list', () => {
    const r = evaluateGates(a, 'healthcare', DONE);
    expect(r.find((g) => g.id === 'G-U3')?.affectedCategories).toBe('all');
    expect(r.find((g) => g.id === 'G-H1')?.affectedCategories).toEqual(['phi-touching']);
  });
  it('the same answers under financial fire G-F3 instead, and no healthcare gate', () => {
    const r = evaluateGates(a, 'financial', DONE);
    expect(r.some((g) => g.id.startsWith('G-H'))).toBe(false);
    expect(r.find((g) => g.id === 'G-F3')?.status).toBe('warned-severe');
    expect(r.find((g) => g.id === 'G-F1')?.status).toBe('blocked'); // Q4.3 = 0 <= 2
  });
  it('blockedCategories collects only blocked gates; warnings never exclude', () => {
    expect(blockedCategories(evaluateGates(a, 'healthcare', DONE))).toEqual(new Set(['phi-touching']));
  });
});

describe('runConsistencyChecks', () => {
  const d = scores(80, 50, 50, 80, 50, 50, 50);
  const DONE = { impactAssessment: 'completed' } as const;
  it('C1 (mature data, undocumented process), C3 (budget, no sponsor), C5 (search without APIs)', () => {
    const a = maxAnswersExcept({ '3.1': 1, '6.1': 0, '6.2': 3, '2.1': 0, '2.4': 3 });
    expect(runConsistencyChecks(a, d, 3, DONE).map((f) => f.id)).toEqual(['C1', 'C3', 'C5']);
  });
  it('C2: governance >= 75 with no written policy', () => {
    const a = maxAnswersExcept({ '4.1': 0 });
    expect(runConsistencyChecks(a, d, 3, DONE).map((f) => f.id)).toEqual(['C2']);
  });
  it('C4 fires on every dimension >= 80 OR band Mature (spec ruling 3)', () => {
    const a = maxAnswersExcept({});
    expect(runConsistencyChecks(a, scores(80, 80, 80, 80, 80, 80, 80), 4, DONE).map((f) => f.id)).toEqual(['C4']);
    expect(runConsistencyChecks(a, scores(100, 100, 100, 100, 100, 75, 100), 5, DONE).map((f) => f.id)).toEqual(['C4']);
    expect(runConsistencyChecks(a, scores(100, 100, 100, 100, 100, 75, 100), 4, DONE)).toEqual([]);
    // v1.4: D7 counts too — every dimension but D7 at 80 does not fire it.
    expect(runConsistencyChecks(a, scores(80, 80, 80, 80, 80, 80, 75), 4, DONE)).toEqual([]);
  });
  it('C6 (issue 9): governance >= 75 on sensitive data with no completed impact assessment', () => {
    const a = maxAnswersExcept({ '4.2': 3 });
    const ids = (ia: 'no-personal-data' | 'no' | 'in-progress' | 'completed', dims = d) => runConsistencyChecks(a, dims, 3, { impactAssessment: ia }).map((f) => f.id);
    expect(ids('no')).toEqual(['C6']);
    expect(ids('in-progress')).toEqual(['C6']);
    expect(ids('completed')).toEqual([]);
    expect(ids('no-personal-data')).toEqual([]);
    expect(ids('no', scores(80, 50, 50, 70, 50, 50, 50))).toEqual([]); // D4 below 75
  });
});

describe('assignBand / assignCompensationBand', () => {
  it('maps integer scores onto the doc\'s ranges at every boundary', () => {
    const at = (s: number) => assignBand(s).label;
    expect([0, 25, 26, 45, 46, 65, 66, 80, 81, 100].map(at)).toEqual([
      'Foundational', 'Foundational', 'Developing', 'Developing', 'Operational-capable',
      'Operational-capable', 'Scaling-capable', 'Scaling-capable', 'Mature', 'Mature',
    ]);
  });
  it('gap bands: [0,5) balanced, [5,15] moderate, (15,inf) severe', () => {
    expect([0, 4.9, 5, 15, 15.1, 40].map(assignCompensationBand)).toEqual([
      'balanced', 'balanced', 'moderate', 'moderate', 'severe', 'severe',
    ]);
  });
});
