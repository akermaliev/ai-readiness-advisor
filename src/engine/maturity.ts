/**
 * v1.4 — per-dimension maturity levels, the profile pattern, and the assessment text.
 *
 * Every number here comes from the company's own answers; no model is involved. Levels are
 * estimated from unverified self-report and are labelled that way wherever they are shown.
 *
 *   Level by points   the dimension's raw 0-20 score mapped onto five bands.
 *   Minimum check     every question in the dimension must meet the level's minimum (L3 ≥ 1,
 *                     L4 ≥ 2, L5 ≥ 4). If one does not, the level shown is the highest whose
 *                     minimum every question meets.
 *
 * Top answers: an answer at its question's top option, or Q4.2 = 3 ("Yes, with documented
 * controls"). Q4.2's scale is inverted, so documented controls are as ready as a company
 * that handles sensitive data can be; without this it could never reach L5 in D4 and would
 * be listed as a gap. `isTopAnswer` is the one place this rule lives: the minimum check, the
 * assessment text and the model's input all read it. Gates still read the raw answer.
 *
 * There is no overall maturity level. The profile pattern describes the shape of the seven
 * levels; it never says what to fix first. The computed fix-first (sensitivity) stays the
 * only "do this first".
 *
 * Pure, like the rest of the engine.
 */
import { dimensions, MAX_DIMENSION_RAW, questionBank, questionsByDimension } from '../data/questionBank';
import type { DimensionId, OptionPoints, Question, QuestionId, RubricAnswers } from '../data/types';
import { DIMENSION_IDS, mapDimensions } from './dimensions';

export type MaturityLevel = 1 | 2 | 3 | 4 | 5;

export interface MaturityLevelDefinition {
  readonly level: MaturityLevel;
  readonly label: string;
  /** Inclusive raw-point range out of 20. */
  readonly minPoints: number;
  readonly maxPoints: number;
  /** The minimum every question in the dimension must score for this level to be shown. */
  readonly questionMinimum: OptionPoints;
}

export const MATURITY_LEVELS = [
  { level: 1, label: 'Ad hoc', minPoints: 0, maxPoints: 4, questionMinimum: 0 },
  { level: 2, label: 'Emerging', minPoints: 5, maxPoints: 9, questionMinimum: 0 },
  { level: 3, label: 'Established', minPoints: 10, maxPoints: 14, questionMinimum: 1 },
  { level: 4, label: 'Consistent', minPoints: 15, maxPoints: 17, questionMinimum: 2 },
  { level: 5, label: 'Leading', minPoints: 18, maxPoints: 20, questionMinimum: 4 },
] as const satisfies readonly MaturityLevelDefinition[];

/** Shown with every level. */
export const MATURITY_BASIS = 'estimated from unverified self-report';

/** The level the improvement path aims for. */
export const IMPROVEMENT_TARGET_LEVEL: MaturityLevel = 4;

const definition = (level: MaturityLevel): MaturityLevelDefinition => {
  const d = MATURITY_LEVELS.find((l) => l.level === level);
  if (d === undefined) throw new RangeError(`Unknown maturity level: ${String(level)}`);
  return d;
};

export const maturityLabel = (level: MaturityLevel): string => definition(level).label;
export const questionMinimum = (level: MaturityLevel): OptionPoints => definition(level).questionMinimum;

/** The level a raw 0-20 score falls in, before the minimum check. */
export function levelByPoints(raw: number): MaturityLevel {
  const d = MATURITY_LEVELS.find((l) => raw >= l.minPoints && raw <= l.maxPoints);
  if (d === undefined) throw new RangeError(`Raw score ${raw} is outside 0-${MAX_DIMENSION_RAW}`);
  return d.level;
}

const TOP_POINTS: Readonly<Record<QuestionId, number>> = Object.fromEntries(
  questionBank.map((q) => [q.id, Math.max(...q.options.map((o) => o.points))]),
) as Record<QuestionId, number>;

/** Q4.2 "Yes, with documented controls": treated as a top answer (see the header). */
const Q42_DOCUMENTED_CONTROLS = 3;

/**
 * Whether an answer counts as a top answer: its question's top option, or Q4.2 = 3.
 * Shared by the minimum check, the assessment text and the model's input, so they cannot drift.
 */
export function isTopAnswer(questionId: QuestionId, points: number): boolean {
  return points >= TOP_POINTS[questionId] || (questionId === '4.2' && points === Q42_DOCUMENTED_CONTROLS);
}

/** Whether one answer meets a level's per-question minimum. A top answer meets every minimum. */
export function meetsQuestionMinimum(questionId: QuestionId, points: number, level: MaturityLevel): boolean {
  return points >= questionMinimum(level) || isTopAnswer(questionId, points);
}

export interface CappingQuestion {
  readonly questionId: QuestionId;
  readonly points: OptionPoints;
  /** The minimum this question needed for the level by points. */
  readonly needed: OptionPoints;
}

export interface DimensionMaturity {
  readonly dimensionId: DimensionId;
  /** 0-20. */
  readonly raw: number;
  readonly levelByPoints: MaturityLevel;
  /** The level shown: the level by points, or the highest lower level whose minimum every question meets. */
  readonly level: MaturityLevel;
  /** The questions below the minimum for the level by points, in question order. Empty when not capped. */
  readonly cappedBy: readonly CappingQuestion[];
}

export function dimensionMaturity(answers: RubricAnswers, dimensionId: DimensionId): DimensionMaturity {
  const qs = questionsByDimension[dimensionId];
  const raw = qs.reduce((sum, q) => sum + answers[q.id], 0);
  const byPoints = levelByPoints(raw);
  const passes = (level: MaturityLevel) => qs.every((q) => meetsQuestionMinimum(q.id, answers[q.id], level));
  let level: MaturityLevel = byPoints;
  while (level > 1 && !passes(level)) level = (level - 1) as MaturityLevel;
  const cappedBy = qs
    .filter((q) => !meetsQuestionMinimum(q.id, answers[q.id], byPoints))
    .map((q) => ({ questionId: q.id, points: answers[q.id], needed: questionMinimum(byPoints) }));
  return { dimensionId, raw, levelByPoints: byPoints, level, cappedBy };
}

/* ------------------------------------------------------------------ *
 * Profile pattern
 * ------------------------------------------------------------------ */

export type MaturityPattern =
  | { readonly kind: 'early-across-the-board' }
  | { readonly kind: 'ready-across-the-board' }
  | { readonly kind: 'tools-ahead-of-direction' }
  | { readonly kind: 'ambition-ahead-of-foundations' }
  | { readonly kind: 'systems-ahead-of-people' }
  | {
    readonly kind: 'uneven';
    readonly highest: { readonly level: MaturityLevel; readonly dimensions: readonly DimensionId[] };
    readonly lowest: { readonly level: MaturityLevel; readonly dimensions: readonly DimensionId[] };
  }
  | { readonly kind: 'even'; readonly level: MaturityLevel };

export type MaturityPatternKind = MaturityPattern['kind'];

/**
 * The shape of the seven shown (capped) levels. Checked in order; the first match wins.
 * For "Even at Level N", N is the median of the seven levels. With at most one level between
 * them there are only two values, so the median is also the level most dimensions share.
 */
export function maturityPattern(levels: Readonly<Record<DimensionId, MaturityLevel>>): MaturityPattern {
  const all = DIMENSION_IDS.map((id) => levels[id]);
  const max = Math.max(...all) as MaturityLevel;
  const min = Math.min(...all) as MaturityLevel;
  const foundations = Math.min(levels.D1, levels.D2);
  if (all.every((l) => l <= 2)) return { kind: 'early-across-the-board' };
  if (all.every((l) => l >= 4)) return { kind: 'ready-across-the-board' };
  if (levels.D2 >= levels.D6 + 2) return { kind: 'tools-ahead-of-direction' };
  if (levels.D6 >= foundations + 2) return { kind: 'ambition-ahead-of-foundations' };
  if (Math.min(levels.D5, levels.D7) <= foundations - 2) return { kind: 'systems-ahead-of-people' };
  if (max - min >= 2) {
    return {
      kind: 'uneven',
      highest: { level: max, dimensions: DIMENSION_IDS.filter((id) => levels[id] === max) },
      lowest: { level: min, dimensions: DIMENSION_IDS.filter((id) => levels[id] === min) },
    };
  }
  const sorted = [...all].sort((a, b) => a - b);
  return { kind: 'even', level: sorted[Math.floor(sorted.length / 2)] ?? min };
}

const dimensionName = (id: DimensionId): string => dimensions.find((d) => d.id === id)?.name ?? id;
const dimensionLabel = (id: DimensionId): string => `${id} ${dimensionName(id)}`;
const listOf = (items: readonly string[]): string =>
  items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1] ?? ''}`;

/** The pattern's name, e.g. "Even at Level 3". */
export function patternLabel(p: MaturityPattern): string {
  switch (p.kind) {
    case 'early-across-the-board': return 'Early across the board';
    case 'ready-across-the-board': return 'Ready across the board';
    case 'tools-ahead-of-direction': return 'Tools ahead of direction';
    case 'ambition-ahead-of-foundations': return 'Ambition ahead of foundations';
    case 'systems-ahead-of-people': return 'Systems ahead of people';
    case 'uneven': return 'Uneven';
    case 'even': return `Even at Level ${p.level}`;
  }
}

/** One descriptive sentence. Describes the shape only; never says what to fix first. */
export function patternDescription(p: MaturityPattern, levels: Readonly<Record<DimensionId, MaturityLevel>>): string {
  const foundations = Math.min(levels.D1, levels.D2) as MaturityLevel;
  switch (p.kind) {
    case 'early-across-the-board':
      return 'Every dimension is at Level 2 or below.';
    case 'ready-across-the-board':
      return 'Every dimension is at Level 4 or above.';
    case 'tools-ahead-of-direction':
      return `${dimensionLabel('D2')} is at Level ${levels.D2}, two or more levels above ${dimensionLabel('D6')} at Level ${levels.D6}.`;
    case 'ambition-ahead-of-foundations':
      return `${dimensionLabel('D6')} is at Level ${levels.D6}, two or more levels above the lower of ${dimensionLabel('D1')} and ${dimensionLabel('D2')} (Level ${foundations}).`;
    case 'systems-ahead-of-people':
      return `The lower of ${dimensionLabel('D5')} and ${dimensionLabel('D7')} is at Level ${Math.min(levels.D5, levels.D7)}, two or more levels below the lower of ${dimensionLabel('D1')} and ${dimensionLabel('D2')} (Level ${foundations}).`;
    case 'uneven':
      return `Levels range from Level ${p.highest.level} (${listOf(p.highest.dimensions.map(dimensionLabel))}) down to Level ${p.lowest.level} (${listOf(p.lowest.dimensions.map(dimensionLabel))}).`;
    case 'even':
      return DIMENSION_IDS.every((id) => levels[id] === p.level)
        ? `All seven dimensions are at Level ${p.level}.`
        : `All seven dimensions are within one level of each other; most are at Level ${p.level}.`;
  }
}

/* ------------------------------------------------------------------ *
 * Assessment text
 * ------------------------------------------------------------------ */

export interface AnswerNote {
  readonly questionId: QuestionId;
  readonly points: OptionPoints;
  /** The selected option's label. */
  readonly label: string;
  /** e.g. 'Q1.4 Data quality checks: "Never checked"'. */
  readonly text: string;
}

export interface DimensionAssessment {
  readonly dimensionId: DimensionId;
  /** e.g. "Level 3 — Established". */
  readonly level: string;
  /** e.g. "Level 2 — capped from Level 4 because Q1.4 Data quality checks scored 0 (needs 2)"; null when not capped. */
  readonly cap: string | null;
  /** Top answers (`isTopAnswer`): the question's top option, or Q4.2 = 3. */
  readonly strengths: readonly AnswerNote[];
  /** The dimension's lowest answers (all tied at the lowest score), excluding top answers. */
  readonly gaps: readonly AnswerNote[];
}

const topicOf = (id: QuestionId): string => questionBank.find((q) => q.id === id)?.topic ?? '';

const note = (q: Question, points: OptionPoints): AnswerNote => {
  const label = q.options.find((o) => o.points === points)?.label ?? '';
  return { questionId: q.id, points, label, text: `Q${q.id} ${q.topic}: "${label}"` };
};

export function dimensionAssessment(answers: RubricAnswers, m: DimensionMaturity): DimensionAssessment {
  const qs = questionsByDimension[m.dimensionId];
  const strengths = qs.filter((q) => isTopAnswer(q.id, answers[q.id])).map((q) => note(q, answers[q.id]));
  const belowTop = qs.filter((q) => !isTopAnswer(q.id, answers[q.id]));
  const lowest = Math.min(...belowTop.map((q) => answers[q.id]));
  const gaps = belowTop.filter((q) => answers[q.id] === lowest).map((q) => note(q, answers[q.id]));
  const reasons = m.cappedBy.map((c) => `Q${c.questionId} ${topicOf(c.questionId)} scored ${c.points} (needs ${c.needed})`);
  return {
    dimensionId: m.dimensionId,
    level: `Level ${m.level} — ${maturityLabel(m.level)}`,
    cap: m.cappedBy.length === 0 ? null : `Level ${m.level} — capped from Level ${m.levelByPoints} because ${listOf(reasons)}`,
    strengths,
    gaps,
  };
}

/* ------------------------------------------------------------------ *
 * Whole assessment
 * ------------------------------------------------------------------ */

export interface MaturityAssessment {
  /** Always "estimated from unverified self-report". */
  readonly basis: string;
  /** D1→D7. */
  readonly dimensions: readonly DimensionMaturity[];
  readonly pattern: MaturityPattern;
  readonly patternLabel: string;
  readonly patternDescription: string;
  /** D1→D7. */
  readonly assessments: readonly DimensionAssessment[];
}

export function assessMaturity(answers: RubricAnswers): MaturityAssessment {
  const byId = mapDimensions((id) => dimensionMaturity(answers, id));
  const dims = DIMENSION_IDS.map((id) => byId[id]);
  const levels = mapDimensions((id) => byId[id].level);
  const pattern = maturityPattern(levels);
  return {
    basis: MATURITY_BASIS,
    dimensions: dims,
    pattern,
    patternLabel: patternLabel(pattern),
    patternDescription: patternDescription(pattern, levels),
    assessments: dims.map((d) => dimensionAssessment(answers, d)),
  };
}
