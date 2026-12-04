import { useId } from 'react';
import { dimensionName } from './lookups';
import {
  AFTER_LEGEND, axisLevelText, axisPoint, CAPPED_LEGEND, LAYOUT, labelPosition, LEVEL_RING, profilePoints, RING_LEGEND, ringPoints,
  valuePosition, type MaturityChartData,
} from './chartGeometry';

const pts = (p: readonly (readonly [number, number])[]) => p.map((q) => q.join(',')).join(' ');

/**
 * v1.4 — the seven-sided chart: radius is each dimension's score (0-100), dashed ring at 75
 * (the Level 4 score threshold, named in the legend), a hollow amber vertex for a dimension an
 * answer caps, and, when the report shows a fix plan, a dashed outline of the profile once the
 * fix-first dimension reaches Level 4. Hand-drawn SVG; colors from the theme tokens. A
 * visually hidden table carries the same values for screen readers.
 */
export function MaturityChart({ data }: { data: MaturityChartData }) {
  const titleId = useId();
  const { axes, after } = data;
  const { w, h, cx, cy, r, font } = LAYOUT;
  const profile = profilePoints(axes.map((a) => a.score));
  const anyCapped = axes.some((a) => a.capped);
  // Values get a halo in the panel color, so lines never run through them.

  return (
    <figure data-testid="maturity-chart">
      <svg viewBox={`0 0 ${w} ${h}`} className="mx-auto block h-auto w-full max-w-[460px]" role="img" aria-labelledby={titleId}>
        <title id={titleId}>{`Seven-sided chart of dimension scores from 0 to 100, with a dashed ring at ${LEVEL_RING}, the Level 4 score threshold.${anyCapped ? ' Hollow amber dots mark dimensions whose level one answer caps.' : ''} The table that follows lists each value.`}</title>
        {[25, 50, 100].map((v) => <polygon key={v} points={pts(ringPoints(v))} className="fill-none stroke-line" strokeWidth={1} />)}
        {axes.map((a, i) => {
          const [x, y] = axisPoint(cx, cy, r, i, 100);
          return <line key={a.id} x1={cx} y1={cy} x2={x} y2={y} className="stroke-line" strokeWidth={1} />;
        })}
        <polygon points={pts(profile)} className="fill-accent/15 stroke-accent" strokeWidth={2} strokeLinejoin="round" data-testid="chart-profile" />
        <polygon points={pts(ringPoints(LEVEL_RING))} className="fill-none stroke-ink-3" strokeWidth={1.25} strokeDasharray="3 3" data-testid="chart-level-ring" />
        {after !== null && (
          <polygon points={pts(profilePoints(axes.map((a) => after.scores[a.id])))} className="fill-none stroke-ink" strokeWidth={1.5}
            strokeDasharray="7 4" strokeLinejoin="round" data-testid="chart-after" />
        )}
        {profile.map(([x, y], i) => (axes[i]?.capped
          ? <circle key={axes[i]?.id} cx={x} cy={y} r={5} className="fill-panel stroke-warning-strong" strokeWidth={2.25} data-testid="chart-capped-vertex" />
          : <circle key={axes[i]?.id} cx={x} cy={y} r={3.5} className="fill-accent" />))}
        {axes.map((a, i) => {
          const [x, y] = valuePosition(i, a.score);
          return <text key={a.id} x={x} y={y} className="fill-ink stroke-panel font-semibold tabular-nums" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round" fontSize={font.value} textAnchor="middle">{a.score}</text>;
        })}
        {axes.map((a, i) => {
          const l = labelPosition(i);
          return (
            <g key={a.id}>
              <text x={l.x} y={l.y} textAnchor={l.anchor} fontSize={font.label} className="fill-ink font-medium">{a.label}</text>
              <text x={l.x} y={l.levelY} textAnchor={l.anchor} fontSize={font.level} className="fill-ink-2">Level {a.level}</text>
            </g>
          );
        })}
      </svg>

      <figcaption className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs text-ink-2" data-testid="chart-legend">
        <span className="inline-flex items-center gap-1.5">
          <svg width="22" height="10" aria-hidden="true"><rect x="1" y="1" width="20" height="8" rx="1" className="fill-accent/15 stroke-accent" strokeWidth={1.5} /></svg>
          Your answers
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" className="stroke-ink-3" strokeWidth={1.25} strokeDasharray="3 3" /></svg>
          {RING_LEGEND}
        </span>
        {anyCapped && (
          <span className="inline-flex items-center gap-1.5" data-testid="chart-capped-legend">
            <svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" className="fill-panel stroke-warning-strong" strokeWidth={2} /></svg>
            {CAPPED_LEGEND}
          </span>
        )}
        {after !== null && (
          <span className="inline-flex items-center gap-1.5" data-testid="chart-after-legend">
            <svg width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" className="stroke-ink" strokeWidth={1.5} strokeDasharray="7 4" /></svg>
            {AFTER_LEGEND}
          </span>
        )}
      </figcaption>

      {/* A table ignores width: 1px, so the visually hidden wrapper is a div. */}
      <div className="sr-only">
        <table data-testid="chart-table">
          <caption>Dimension scores and maturity levels{after !== null ? `, and the score after ${after.dimensionId} reaches Level 4` : ''}</caption>
          <thead>
            <tr><th scope="col">Dimension</th><th scope="col">Score out of 100</th><th scope="col">Level</th>{after !== null && <th scope="col">After the fix plan</th>}</tr>
          </thead>
          <tbody>
            {axes.map((a) => (
              <tr key={a.id}>
                <th scope="row">{a.id} {dimensionName(a.id)}</th>
                <td>{a.score}</td>
                <td>{axisLevelText(a)}</td>
                {after !== null && <td>{after.scores[a.id]}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
