/**
 * v1.4 — maturity levels, the minimum check, profile patterns, assessment text, and the
 * Level 4 improvement path. Exhaustive over each dimension's answer combinations; no random data.
 */
import { describe, expect, it } from 'vitest';
import { calibrationPersonas } from '../../data/calibrationPersonas';
import { questionBank, questionsByDimension } from '../../data/questionBank';
import type { DimensionId, OptionPoints, ReadinessInput, RubricAnswers } from '../../data/types';
import { DIMENSION_IDS, mapDimensions } from '../dimensions';
import { improvementPath } from '../improvementPath';
import {
  assessMaturity, dimensionAssessment, dimensionMaturity, isTopAnswer, levelByPoints, maturityPattern, meetsQuestionMinimum,
  MATURITY_BASIS, type MaturityLevel,
} from '../maturity';
import { maxAnswersExcept } from './helpers';

/** Every combination of option values for one dimension's four questions, in question order. */
function combinations(dim: DimensionId): OptionPoints[][] {
  return questionsByDimension[dim].reduce<OptionPoints[][]>(
    (acc, q) => acc.flatMap((prefix) => q.options.map((o) => [...prefix, o.points])), [[]]);
}

/** All other dimensions at their top option; this dimension set to `values`. */
function withDimension(dim: DimensionId, values: readonly OptionPoints[]): RubricAnswers {
  const overrides = Object.fromEntries(questionsByDimension[dim].map((q, i) => [q.id, values[i] ?? 0]));
  return maxAnswersExcept(overrides);
}

const inputFor = (rubricAnswers: RubricAnswers): ReadinessInput =>
  ({ rubricAnswers, industry: 'tech-saas', sizeBand: '50-250', impactAssessment: 'completed' });

const levels = (v: readonly MaturityLevel[]): Readonly<Record<DimensionId, MaturityLevel>> =>
  mapDimensions((id) => v[DIMENSION_IDS.indexOf(id)] ?? 1);

describe('levels by points', () => {
  it('L1 0-4, L2 5-9, L3 10-14, L4 15-17, L5 18-20', () => {
    const expected = [1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5];
    expect(Array.from({ length: 21 }, (_, raw) => levelByPoints(raw))).toEqual(expected);
    expect(() => levelByPoints(21)).toThrow(RangeError);
  });

  it.each(DIMENSION_IDS)('%s: every level 1-5 is reachable', (dim) => {
    const seen = new Set(combinations(dim).map((c) => dimensionMaturity(withDimension(dim, c), dim).level));
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it.each(DIMENSION_IDS)('%s: the level shown never exceeds the level by points, and every question meets its minimum', (dim) => {
    for (const c of combinations(dim)) {
      const a = withDimension(dim, c);
      const m = dimensionMaturity(a, dim);
      expect(m.level).toBeLessThanOrEqual(m.levelByPoints);
      for (const q of questionsByDimension[dim]) expect(meetsQuestionMinimum(q.id, a[q.id], m.level), `${dim} ${c.join(',')}`).toBe(true);
      // Highest passing level: either uncapped, or the next level up fails for some question.
      expect(m.cappedBy.length === 0).toBe(m.level === m.levelByPoints);
    }
  });
});

describe('the minimum check', () => {
  it('5,5,5,3 shows Level 4 (capped from 5) and 5,5,5,0 shows Level 2 (capped from 4), in D1, D2 and D7', () => {
    for (const dim of ['D1', 'D2', 'D7'] as const) {
      const [, , , last] = questionsByDimension[dim];
      const high = dimensionMaturity(withDimension(dim, [5, 5, 5, 3]), dim);
      expect([high.levelByPoints, high.level], dim).toEqual([5, 4]);
      expect(high.cappedBy).toEqual([{ questionId: last?.id, points: 3, needed: 4 }]);
      const low = dimensionMaturity(withDimension(dim, [5, 5, 5, 0]), dim);
      expect([low.levelByPoints, low.level], dim).toEqual([4, 2]);
      expect(low.cappedBy).toEqual([{ questionId: last?.id, points: 0, needed: 2 }]);
    }
  });

  it('the cap line reads as specified: "Level 2 — capped from Level 4 because Q1.4 Data quality checks scored 0 (needs 2)"', () => {
    const a = withDimension('D1', [5, 5, 5, 0]);
    expect(dimensionAssessment(a, dimensionMaturity(a, 'D1')).cap).toBe('Level 2 — capped from Level 4 because Q1.4 Data quality checks scored 0 (needs 2)');
  });

  it('lists every capping question with the minimum it needed', () => {
    const a = withDimension('D7', [0, 5, 5, 5]); // 15 points: L4 needs every answer >= 2
    const m = dimensionMaturity(a, 'D7');
    expect(m.level).toBe(2);
    expect(m.cappedBy).toEqual([{ questionId: '7.1', points: 0, needed: 2 }]);
    const b = withDimension('D7', [1, 1, 4, 4]); // 10 points: L3 needs every answer >= 1, both pass
    expect(dimensionMaturity(b, 'D7')).toMatchObject({ levelByPoints: 3, level: 3, cappedBy: [] });
    const c = withDimension('D7', [1, 1, 5, 5]); // 12 points, L3 by points and shown
    expect(dimensionMaturity(c, 'D7').level).toBe(3);
    const d = withDimension('D1', [4, 5, 5, 1]); // 15 points: Q1.4 = 1 fails L4 (2), passes L3 (1)
    expect(dimensionAssessment(d, dimensionMaturity(d, 'D1')).cap).toBe('Level 3 — capped from Level 4 because Q1.4 Data quality checks scored 1 (needs 2)');
  });

  it('Q4.2 exception: "Yes, with documented controls" (3) meets the Level 5 minimum; no other question gets it', () => {
    expect(meetsQuestionMinimum('4.2', 3, 5)).toBe(true);
    expect(meetsQuestionMinimum('4.1', 3, 5)).toBe(false);
    expect(meetsQuestionMinimum('4.2', 0, 5)).toBe(false);
    const withControls = withDimension('D4', [5, 3, 5, 5]); // 18 points
    expect(dimensionMaturity(withControls, 'D4')).toMatchObject({ levelByPoints: 5, level: 5, cappedBy: [] });
    const policyAtThree = withDimension('D4', [3, 5, 5, 5]); // 18 points, but Q4.1 = 3 is not excepted
    expect(dimensionMaturity(policyAtThree, 'D4')).toMatchObject({
      levelByPoints: 5, level: 4, cappedBy: [{ questionId: '4.1', points: 3, needed: 4 }],
    });
  });
});

describe('improvement path targets Level 4', () => {
  it.each(DIMENSION_IDS)('%s: from every combination below adequate (75), the path ends at exactly Level 4', (dim) => {
    for (const c of combinations(dim)) {
      const a = withDimension(dim, c);
      const raw = c.reduce<number>((s, v) => s + v, 0);
      if (raw * 5 >= 75) continue;
      const path = improvementPath(inputFor(a), dim);
      const label = `${dim} ${c.join(',')}`;
      expect(path.levelAfter, label).toBe(4);
      expect(path.reachesTarget, label).toBe(true);
      // One change per question, and the path stops as soon as Level 4 is reached.
      const ids = path.steps.map((s) => s.questionId);
      expect(new Set(ids).size, label).toBe(ids.length);
      const beforeLast = path.steps.length > 1 ? path.steps[path.steps.length - 2]?.levelAfter : path.levelBefore;
      expect(beforeLast, label).toBeLessThan(4);
    }
  });

  it('from every combination below Level 4, including those capped at 75 or more, the path reaches Level 4; it ends at Level 5 only for D4 = 5,0,5,5', () => {
    const overshoot: string[] = [];
    for (const dim of DIMENSION_IDS) {
      for (const c of combinations(dim)) {
        const a = withDimension(dim, c);
        if (dimensionMaturity(a, dim).level >= 4) continue;
        const path = improvementPath(inputFor(a), dim);
        expect(path.levelAfter, `${dim} ${c.join(',')}`).toBeGreaterThanOrEqual(4);
        if (path.levelAfter !== 4) overshoot.push(`${dim} ${c.join(',')} -> L${path.levelAfter}`);
      }
    }
    // Q4.2 0 -> 3 (its first option >= 2) gives 18 points, and Q4.2 = 3 meets the L5 minimum.
    // Only reachable from 75 or above, so never from a fix-first dimension (always below 75).
    expect(overshoot).toEqual(['D4 5,0,5,5 -> L5']);
  });

  it('a dimension already at Level 4 or above needs no steps', () => {
    const a = withDimension('D7', [4, 4, 4, 4]);
    const path = improvementPath(inputFor(a), 'D7');
    expect(path.steps).toEqual([]);
    expect([path.levelBefore, path.levelAfter]).toEqual([4, 4]);
  });
});

describe('profile pattern', () => {
  it('checks the rules in order, first match wins', () => {
    //                     D1 D2 D3 D4 D5 D6 D7
    expect(maturityPattern(levels([2, 2, 1, 2, 1, 2, 2]))).toEqual({ kind: 'early-across-the-board' });
    expect(maturityPattern(levels([4, 5, 4, 4, 4, 4, 5]))).toEqual({ kind: 'ready-across-the-board' });
    expect(maturityPattern(levels([3, 4, 3, 3, 3, 2, 3]))).toEqual({ kind: 'tools-ahead-of-direction' });
    expect(maturityPattern(levels([3, 3, 3, 3, 3, 5, 3]))).toEqual({ kind: 'ambition-ahead-of-foundations' });
    expect(maturityPattern(levels([4, 4, 4, 4, 2, 4, 3]))).toEqual({ kind: 'systems-ahead-of-people' });
    expect(maturityPattern(levels([4, 4, 5, 3, 4, 4, 4]))).toEqual({
      kind: 'uneven', highest: { level: 5, dimensions: ['D3'] }, lowest: { level: 3, dimensions: ['D4'] },
    });
    expect(maturityPattern(levels([3, 3, 3, 4, 3, 3, 3]))).toEqual({ kind: 'even', level: 3 });
    expect(maturityPattern(levels([3, 3, 3, 4, 4, 4, 4]))).toEqual({ kind: 'even', level: 4 });
  });

  it('earlier rules win where two hold', () => {
    // Tools (D2 5 >= D6 3 + 2) and ambition (D6 3 >= min(D1, D2) 1 + 2) both hold: tools wins.
    expect(maturityPattern(levels([1, 5, 3, 3, 3, 3, 3])).kind).toBe('tools-ahead-of-direction');
    // Ambition and systems both hold: ambition wins.
    expect(maturityPattern(levels([3, 3, 3, 3, 1, 5, 3])).kind).toBe('ambition-ahead-of-foundations');
    // Systems implies a range of 2 or more; systems wins over uneven.
    expect(maturityPattern(levels([5, 5, 5, 5, 3, 5, 5])).kind).toBe('systems-ahead-of-people');
  });

  it('calibration personas: weak and foundational Early, median Even at Level 2, strong Uneven', () => {
    const pattern = (id: string) => {
      const p = calibrationPersonas.find((x) => x.id === id);
      if (p === undefined) throw new Error(id);
      return assessMaturity(p.input.rubricAnswers);
    };
    expect(pattern('weak').patternLabel).toBe('Early across the board');
    expect(pattern('foundational').patternLabel).toBe('Early across the board');
    expect(pattern('median').pattern).toEqual({ kind: 'even', level: 2 });
    expect(pattern('median').patternLabel).toBe('Even at Level 2');
    expect(pattern('strong').pattern).toEqual({
      kind: 'uneven', highest: { level: 5, dimensions: ['D3'] }, lowest: { level: 3, dimensions: ['D1', 'D2', 'D6', 'D7'] },
    });
    expect(pattern('median').dimensions.map((d) => d.level)).toEqual([2, 3, 3, 2, 3, 2, 2]);
    expect(pattern('strong').dimensions.map((d) => d.level)).toEqual([3, 3, 5, 4, 4, 3, 3]);
  });

  it('the description never prescribes', () => {
    for (const p of calibrationPersonas) {
      expect(assessMaturity(p.input.rubricAnswers).patternDescription).not.toMatch(/fix|first|should|must|priorit|recommend|focus/i);
    }
  });
});

describe('assessment text', () => {
  it('level, strengths (top-option answers) and gaps (lowest answers), citing question ids', () => {
    const a = withDimension('D1', [5, 2, 2, 1]); // 10 points, L3; Q1.4 = 1 meets L3's minimum
    const t = dimensionAssessment(a, dimensionMaturity(a, 'D1'));
    expect(t).toEqual({
      dimensionId: 'D1',
      level: 'Level 3 — Established',
      cap: null,
      strengths: [{ questionId: '1.1', points: 5, label: 'Integrated system with a defined schema', text: 'Q1.1 Data location: "Integrated system with a defined schema"' }],
      gaps: [{ questionId: '1.4', points: 1, label: 'Checked when something breaks', text: 'Q1.4 Data quality checks: "Checked when something breaks"' }],
    });
  });

  it('isTopAnswer: every question\'s top option, plus Q4.2 = 3 ("Yes, with documented controls") and nothing else', () => {
    for (const dim of DIMENSION_IDS) {
      for (const q of questionsByDimension[dim]) {
        for (const o of q.options) {
          const expected = o.points === 5 || (q.id === '4.2' && o.points === 3);
          expect(isTopAnswer(q.id, o.points), `Q${q.id} = ${o.points}`).toBe(expected);
        }
      }
    }
  });

  it('Q4.2 = 3 is listed under strengths, never under gaps', () => {
    const a = withDimension('D4', [3, 3, 2, 2]); // Q4.2 = 3 is not the top option (5) but counts as top
    const t = dimensionAssessment(a, dimensionMaturity(a, 'D4'));
    expect(t.strengths.map((s) => s.questionId)).toEqual(['4.2']);
    expect(t.gaps.map((g) => g.questionId)).toEqual(['4.3', '4.4']);
    const strong = calibrationPersonas.find((p) => p.id === 'strong')?.input.rubricAnswers ?? maxAnswersExcept({});
    expect(strong['4.2']).toBe(3);
    const s = dimensionAssessment(strong, dimensionMaturity(strong, 'D4'));
    expect(s.strengths.map((x) => x.questionId)).toEqual(['4.1', '4.2', '4.3']);
    expect(s.gaps.map((x) => x.questionId)).toEqual(['4.4']);
  });

  it('ties at the lowest answer are all gaps; an all-top dimension has no gaps', () => {
    const tied = withDimension('D7', [2, 2, 2, 2]);
    expect(dimensionAssessment(tied, dimensionMaturity(tied, 'D7')).gaps.map((g) => g.questionId)).toEqual(['7.1', '7.2', '7.3', '7.4']);
    const top = maxAnswersExcept({});
    const t = dimensionAssessment(top, dimensionMaturity(top, 'D7'));
    expect(t.gaps).toEqual([]);
    expect(t.strengths).toHaveLength(4);
  });

  it('the whole assessment carries the basis and one entry per dimension, D1→D7', () => {
    const m = assessMaturity(maxAnswersExcept({}));
    expect(m.basis).toBe('estimated from unverified self-report');
    expect(MATURITY_BASIS).toBe(m.basis);
    expect(m.dimensions.map((d) => d.dimensionId)).toEqual([...DIMENSION_IDS]);
    expect(m.assessments.map((d) => d.dimensionId)).toEqual([...DIMENSION_IDS]);
    expect(m.patternLabel).toBe('Ready across the board');
  });
});

describe('v1.4 question topic labels', () => {
  it('every scored question has a topic of at most 4 words, all distinct', () => {
    const topics = questionBank.map((q) => q.topic);
    expect(topics).toHaveLength(28);
    expect(new Set(topics).size).toBe(28);
    for (const t of topics) expect(t.trim().split(/\s+/).length).toBeLessThanOrEqual(4);
    expect(questionBank.find((q) => q.id === '4.3')?.topic).toBe('Model oversight');
    expect(questionBank.find((q) => q.id === '7.4')?.topic).toBe('Last rollout');
  });
});
