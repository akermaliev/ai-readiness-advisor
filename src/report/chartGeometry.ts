/**
 * v1.4 — the seven-sided maturity chart's data and geometry, shared by the page (SVG) and the
 * PDF (jsPDF vector drawing), so both draw the same thing. Pure: no React, no DOM.
 *
 *   radius        the dimension's normalized score, 0-100
 *   dashed ring   75, the Level 4 score threshold (named in the legend, not inside the chart)
 *   vertex        a filled dot, or a hollow amber one when an answer caps the dimension's level
 *   after         the profile once the fix-first dimension reaches Level 4, using the engine's
 *                 improvement path; only when the report shows a fix plan (a fix-first dimension
 *                 exists and the ranking is not flat)
 */
import { SENSITIVITY_TARGET } from '../data/bands';
import type { DimensionId, ReadinessInput, ScoringOutput } from '../data/types';
import { improvementPath, maturityLabel, type ImprovementPath, type MaturityAssessment, type MaturityLevel } from '../engine';
import { fixFirstDimension, isFlatSensitivity } from '../model/summary';

/** Short axis labels, D1→D7. */
export const AXIS_LABELS: Readonly<Record<DimensionId, string>> = {
  D1: 'Data', D2: 'Integration', D3: 'Process', D4: 'Governance', D5: 'Talent', D6: 'Strategy', D7: 'Culture',
};

export const LEVEL_RING = SENSITIVITY_TARGET;
export const RING_LEGEND = `${LEVEL_RING}/100: Level 4 score threshold`;
export const AFTER_LEGEND = 'After the fix-first dimension reaches Level 4';
export const CAPPED_LEGEND = 'Capped: one answer limits the level';

export interface ChartAxis {
  readonly id: DimensionId;
  readonly label: string;
  readonly score: number;
  readonly level: MaturityLevel;
  /** The level its points reach; above `level` when an answer caps it. */
  readonly levelByPoints: MaturityLevel;
  /** True when an answer below the minimum caps the level (drawn as a hollow amber vertex). */
  readonly capped: boolean;
}

export interface ChartAfter {
  readonly dimensionId: DimensionId;
  /** Normalized scores once the fix-first dimension reaches Level 4; every other dimension unchanged. */
  readonly scores: Readonly<Record<DimensionId, number>>;
  readonly path: ImprovementPath;
}

export interface MaturityChartData {
  readonly axes: readonly ChartAxis[];
  readonly after: ChartAfter | null;
}

/** The fix plan the report shows: the fix-first dimension's improvement path, or null on a flat ranking or with nothing to fix. */
export function fixPlanPath(output: ScoringOutput, input: ReadinessInput): ImprovementPath | null {
  const fixFirst = fixFirstDimension(output);
  if (fixFirst === null || isFlatSensitivity(output)) return null;
  return improvementPath(input, fixFirst);
}

export function maturityChartData(output: ScoringOutput, input: ReadinessInput, maturity: MaturityAssessment): MaturityChartData {
  const axes = output.dimensions.map((d): ChartAxis => {
    const m = maturity.dimensions.find((x) => x.dimensionId === d.id);
    return {
      id: d.id,
      label: AXIS_LABELS[d.id],
      score: d.normalized,
      level: m?.level ?? 1,
      levelByPoints: m?.levelByPoints ?? 1,
      capped: (m?.cappedBy.length ?? 0) > 0,
    };
  });
  const path = fixPlanPath(output, input);
  const after = path === null ? null : {
    dimensionId: path.dimensionId,
    path,
    scores: Object.fromEntries(output.dimensions.map((d) => [d.id,
      d.id === path.dimensionId ? path.steps[path.steps.length - 1]?.dimensionAfter ?? d.normalized : d.normalized])) as Record<DimensionId, number>,
  };
  return { axes, after };
}

/** The point at `value` (0-100) on axis `i` of `n`, axis 0 straight up, clockwise. */
export function axisPoint(cx: number, cy: number, radius: number, i: number, value: number, n = 7): readonly [number, number] {
  const angle = -Math.PI / 2 + (2 * Math.PI * i) / n;
  const r = (radius * Math.max(0, Math.min(100, value))) / 100;
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

/** Text alignment for a label placed outside axis `i`: left of center ends there, right starts there. */
export function labelAnchor(i: number, n = 7): 'start' | 'middle' | 'end' {
  const x = Math.cos(-Math.PI / 2 + (2 * Math.PI * i) / n);
  return Math.abs(x) < 0.2 ? 'middle' : x > 0 ? 'start' : 'end';
}

/**
 * The chart's layout in its own units (the SVG viewBox; the PDF scales it). Font sizes are
 * chosen so the smallest text is still about 10 px when the chart is 320 px wide on a phone.
 */
export const LAYOUT = {
  w: 440, h: 384, cx: 220, cy: 196, r: 106,
  font: { label: 16, level: 14, value: 15 },
} as const;
const LABEL_R = LAYOUT.r + 24;

/** One ring (a value 0-100 on every axis) as points. */
export function ringPoints(value: number): readonly (readonly [number, number])[] {
  return Array.from({ length: 7 }, (_, i) => axisPoint(LAYOUT.cx, LAYOUT.cy, LAYOUT.r, i, value));
}

/** A profile (one score per axis, D1→D7) as points. */
export function profilePoints(scores: readonly number[]): readonly (readonly [number, number])[] {
  return scores.map((v, i) => axisPoint(LAYOUT.cx, LAYOUT.cy, LAYOUT.r, i, v));
}

/** Where axis `i`'s value is written: just outside its vertex, never on top of the center. */
export function valuePosition(i: number, score: number): readonly [number, number] {
  const [x, y] = axisPoint(LAYOUT.cx, LAYOUT.cy, Math.max(26, (LAYOUT.r * score) / 100 + 15), i, 100);
  return [x, y + LAYOUT.font.value * 0.35];
}

/** Axis `i`'s label: the short name's baseline, the level line below it, and the alignment. */
export function labelPosition(i: number): { readonly x: number; readonly y: number; readonly levelY: number; readonly anchor: 'start' | 'middle' | 'end' } {
  const [x, y] = axisPoint(LAYOUT.cx, LAYOUT.cy, LABEL_R, i, 100);
  const top = i === 0;
  const below = y > LAYOUT.cy;
  const nameY = top ? y - 20 : below ? y + 14 : y + 2;
  return { x, y: nameY, levelY: nameY + LAYOUT.font.level + 2, anchor: labelAnchor(i) };
}

/** Screen-reader text for one axis's level, e.g. "Level 2 — Emerging, capped from Level 4". */
export function axisLevelText(a: ChartAxis): string {
  return `Level ${a.level} — ${maturityLabel(a.level)}${a.capped ? `, capped from Level ${a.levelByPoints}` : ''}`;
}
