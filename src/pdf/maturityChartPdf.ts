/**
 * v1.4 — the seven-sided maturity chart drawn as vector lines and text with jsPDF (no raster
 * image), from the same data and layout as the page's SVG (report/chartGeometry.ts).
 */
import type { jsPDF } from 'jspdf';
import {
  AFTER_LEGEND, axisPoint, CAPPED_LEGEND, LAYOUT, labelPosition, LEVEL_RING, profilePoints, RING_LEGEND, ringPoints,
  valuePosition, type MaturityChartData,
} from '../report/chartGeometry';

type Rgb = readonly [number, number, number];
export interface ChartColors {
  readonly ink: Rgb; readonly ink2: Rgb; readonly ink3: Rgb; readonly line: Rgb; readonly accent: Rgb; readonly accentFill: Rgb;
  /** The capped-dimension marker (the page's --warning-strong). */
  readonly warning: Rgb;
}

const ALIGN = { start: 'left', middle: 'center', end: 'right' } as const;
const LEGEND_FONT = 8.5;
const LEGEND_GAP = 14;
const LEGEND_SWATCH = 19;
const LEGEND_ROW = 13;
/** Space between the chart's bottom edge and the first legend baseline, and after the last row. */
const LEGEND_TOP = 16;
const LEGEND_BOTTOM = 10;

interface LegendItem { readonly text: string; readonly draw: (x0: number, y0: number) => void }

/** Legend items in the page's order: answers, ring, capped (only when a dimension is capped), fix-plan outline (only with one). */
function legendItems(doc: jsPDF, data: MaturityChartData, c: ChartColors): LegendItem[] {
  const swatch = (dash: number[] | null, color: Rgb, width: number) => (x0: number, y0: number) => {
    doc.setDrawColor(...color).setLineWidth(width).setLineDashPattern(dash ?? [], 0).line(x0, y0 - 3, x0 + 14, y0 - 3).setLineDashPattern([], 0);
  };
  return [
    { text: 'Your answers', draw: (x0, y0) => { doc.setFillColor(...c.accentFill).setDrawColor(...c.accent).setLineWidth(1).rect(x0, y0 - 6, 14, 6, 'FD'); } },
    { text: RING_LEGEND, draw: swatch([2, 2], c.ink3, 0.8) },
    ...(data.axes.some((a) => a.capped)
      ? [{ text: CAPPED_LEGEND, draw: (x0: number, y0: number) => { doc.setFillColor(255, 255, 255).setDrawColor(...c.warning).setLineWidth(1.2).circle(x0 + 7, y0 - 3, 2.8, 'FD'); } }]
      : []),
    ...(data.after === null ? [] : [{ text: AFTER_LEGEND, draw: swatch([4.5, 2.5], c.ink, 1) }]),
  ];
}

/** Greedy rows of legend items no wider than `maxWidth`. */
function legendRows(doc: jsPDF, items: readonly LegendItem[], maxWidth: number): { items: LegendItem[]; widths: number[]; total: number }[] {
  doc.setFont('helvetica', 'normal').setFontSize(LEGEND_FONT);
  const rows: { items: LegendItem[]; widths: number[]; total: number }[] = [];
  for (const it of items) {
    const wdt = LEGEND_SWATCH + doc.getTextWidth(it.text);
    const row = rows[rows.length - 1];
    if (row !== undefined && row.total + LEGEND_GAP + wdt <= maxWidth) {
      row.items.push(it); row.widths.push(wdt); row.total += LEGEND_GAP + wdt;
    } else {
      rows.push({ items: [it], widths: [wdt], total: wdt });
    }
  }
  return rows;
}

/** Total height of the chart plus its legend when drawn `size` points wide, the legend wrapping at `legendWidth`. */
export function chartHeight(doc: jsPDF, size: number, data: MaturityChartData, legendWidth: number): number {
  const rows = legendRows(doc, legendItems(doc, data, { ink: [0, 0, 0], ink2: [0, 0, 0], ink3: [0, 0, 0], line: [0, 0, 0], accent: [0, 0, 0], accentFill: [0, 0, 0], warning: [0, 0, 0] }), legendWidth).length;
  return (LAYOUT.h * size) / LAYOUT.w + LEGEND_TOP + (rows - 1) * LEGEND_ROW + LEGEND_BOTTOM;
}

/**
 * Draws the chart with its top-left at (x, y), `size` points wide, then the legend under it,
 * centered on the chart and wrapping at `legendWidth`.
 */
export function drawMaturityChart(doc: jsPDF, x: number, y: number, size: number, data: MaturityChartData, c: ChartColors, legendWidth: number): void {
  const s = size / LAYOUT.w;
  const { cx, cy, r, font } = LAYOUT;
  const at = (p: readonly [number, number]): [number, number] => [x + p[0] * s, y + p[1] * s];
  const polygon = (points: readonly (readonly [number, number])[], style: 'F' | 'S') => {
    const abs = points.map(at);
    const [first] = abs;
    if (first === undefined) return;
    const deltas = abs.slice(1).map((p, i) => [p[0] - (abs[i]?.[0] ?? 0), p[1] - (abs[i]?.[1] ?? 0)]);
    doc.lines(deltas, first[0], first[1], [1, 1], style, true);
  };
  const { axes, after } = data;
  const profile = profilePoints(axes.map((a) => a.score));

  // The profile's fill goes first, so the grid stays visible on top of it.
  doc.setFillColor(...c.accentFill);
  polygon(profile, 'F');
  doc.setDrawColor(...c.line).setLineWidth(0.6).setLineDashPattern([], 0);
  for (const v of [25, 50, 100]) polygon(ringPoints(v), 'S');
  axes.forEach((_, i) => {
    const [x1, y1] = at([cx, cy]);
    const [x2, y2] = at(axisPoint(cx, cy, r, i, 100));
    doc.line(x1, y1, x2, y2);
  });
  doc.setDrawColor(...c.accent).setLineWidth(1.4);
  polygon(profile, 'S');
  doc.setDrawColor(...c.ink3).setLineWidth(0.8).setLineDashPattern([2, 2], 0);
  polygon(ringPoints(LEVEL_RING), 'S');
  if (after !== null) {
    doc.setDrawColor(...c.ink).setLineWidth(1).setLineDashPattern([4.5, 2.5], 0);
    polygon(profilePoints(axes.map((a) => after.scores[a.id])), 'S');
  }
  doc.setLineDashPattern([], 0);
  profile.forEach((p, i) => {
    const [px, py] = at(p);
    if (axes[i]?.capped === true) doc.setFillColor(255, 255, 255).setDrawColor(...c.warning).setLineWidth(1.3).circle(px, py, 3.1, 'FD');
    else doc.setFillColor(...c.accent).circle(px, py, 2.2, 'F');
  });

  // A white backing behind centered text, like the page's halo, so lines never run through it.
  const backed = (text: string, px: number, py: number, size: number) => {
    const tw = doc.getTextWidth(text);
    doc.setFillColor(255, 255, 255).rect(px - tw / 2 - 1.5, py - size * 0.78, tw + 3, size * 0.98, 'F');
    doc.text(text, px, py, { align: 'center' });
  };
  axes.forEach((a, i) => {
    const [vx, vy] = at(valuePosition(i, a.score));
    doc.setFont('helvetica', 'bold').setFontSize(font.value * s).setTextColor(...c.ink);
    backed(String(a.score), vx, vy, font.value * s);
    const l = labelPosition(i);
    const [px, py] = at([l.x, l.y]);
    const [, levelY] = at([l.x, l.levelY]);
    doc.setFont('helvetica', 'bold').setFontSize(font.label * s).setTextColor(...c.ink).text(a.label, px, py, { align: ALIGN[l.anchor] });
    doc.setFont('helvetica', 'normal').setFontSize(font.level * s).setTextColor(...c.ink2).text(`Level ${a.level}`, px, levelY, { align: ALIGN[l.anchor] });
  });

  // Legend, each row centered under the chart, same items and order as the page.
  const rows = legendRows(doc, legendItems(doc, data, c), legendWidth);
  const center = x + size / 2;
  rows.forEach((row, ri) => {
    const legendY = y + LAYOUT.h * s + LEGEND_TOP + ri * LEGEND_ROW;
    let cursor = center - row.total / 2;
    row.items.forEach((it, i) => {
      it.draw(cursor, legendY);
      doc.setFont('helvetica', 'normal').setFontSize(LEGEND_FONT).setTextColor(...c.ink2).text(it.text, cursor + LEGEND_SWATCH, legendY);
      cursor += (row.widths[i] ?? 0) + LEGEND_GAP;
    });
  });
}
