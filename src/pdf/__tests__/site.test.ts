import { describe, expect, it } from 'vitest';
import { calibrationPersonas } from '../../data/calibrationPersonas';
import { assessMaturity, computeReadiness } from '../../engine';
import { viewFromHash } from '../../landing/useHashView';
import { buildFallbackRecommendations } from '../../model/fallback';
import { buildRoadmapView } from '../../model/roadmapView';
import { isFlatSensitivity } from '../../model/summary';
import { axisLevelText, axisPoint, CAPPED_LEGEND, labelAnchor, maturityChartData, RING_LEGEND } from '../../report/chartGeometry';
import { APP_VERSION, CONTACT_URL, REPO_URL } from '../../site';
import { headerCsp, metaCsp, SECURITY_HEADERS } from '../../../security-policy';
import { buildReportPdf, pdfFileName, pdfText } from '../reportPdf';
import packageJson from '../../../package.json?raw';

const out = (id: string) => {
  const p = calibrationPersonas.find((x) => x.id === id);
  if (p === undefined) throw new Error(id);
  return computeReadiness(p.input);
};

describe('v1.2 C2 — PDF helpers', () => {
  it('writes symbols the built-in fonts cannot draw as plain text', () => {
    expect(pdfText('σ 9.9, 51 → 59, Q4.2 ≤ 4, gap ≥ 5, Δ')).toBe('sigma 9.9, 51 -> 59, Q4.2 <= 4, gap >= 5, delta');
    expect(pdfText('curly “quotes” — dash · dot é')).toBe('curly “quotes” — dash · dot é'); // all in Windows-1252
    expect(pdfText('emoji 🚀 and 汉字')).toBe('emoji ? and ??');
  });
  it('names the file ai-readiness-<company-or-industry>-<yyyy-mm-dd>.pdf', () => {
    const d = new Date(2026, 8, 30);
    expect(pdfFileName(out('strong'), 'Northbank & Co.', d)).toBe('ai-readiness-northbank-co-2026-09-30.pdf');
    expect(pdfFileName(out('median'), null, d)).toBe('ai-readiness-manufacturing-logistics-2026-09-30.pdf');
    expect(pdfFileName(out('median'), '   ', d)).toBe('ai-readiness-manufacturing-logistics-2026-09-30.pdf');
    expect(pdfFileName(out('median'), 'Café Münster', d)).toBe('ai-readiness-cafe-munster-2026-09-30.pdf');
  });
  it('builds a PDF for every persona, with and without recommendations', () => {
    for (const p of calibrationPersonas) {
      const o = computeReadiness(p.input);
      const bare = buildReportPdf({ output: o, input: p.input, companyName: null, date: new Date(), recommendations: null });
      expect(bare.getNumberOfPages()).toBeGreaterThanOrEqual(1);
      const recs = buildFallbackRecommendations(o, { primaryBottleneck: 'forecasting-planning', targetFunction: 'sales-marketing' }, p.input);
      const roadmap = buildRoadmapView(recs, o, p.input);
      const withRecs = buildReportPdf({ output: o, input: p.input, companyName: 'X', date: new Date(), recommendations: { kind: 'fallback', generatedAt: new Date(), result: recs, roadmap } });
      expect(withRecs.getNumberOfPages()).toBeGreaterThan(bare.getNumberOfPages() - 1);
      expect(withRecs.output()).toContain('%PDF-');
    }
  });
});

describe('v1.2 C1/C3 — site', () => {
  it('hash views', () => {
    expect(viewFromHash('#terms')).toBe('terms');
    expect(viewFromHash('#privacy')).toBe('privacy');
    expect(['', '#', '#anything'].map(viewFromHash)).toEqual(['main', 'main', 'main']);
  });
  it('APP_VERSION matches package.json', () => {
    const pkg = JSON.parse(packageJson) as { version: string };
    expect(APP_VERSION).toBe(pkg.version);
  });
  it('contact goes to the public repo\'s issue tracker, not a personal address', () => {
    expect(REPO_URL).toBe('https://github.com/akermaliev/ai-readiness-advisor');
    expect(CONTACT_URL).toBe(`${REPO_URL}/issues`);
  });
  it('CSP: only self and api.anthropic.com; frame-ancestors only in the header form', () => {
    expect(headerCsp()).toContain("connect-src 'self' https://api.anthropic.com");
    expect(headerCsp()).toContain("frame-ancestors 'none'");
    expect(metaCsp()).not.toContain('frame-ancestors');
    expect(headerCsp()).not.toMatch(/unsafe-inline|unsafe-eval|\*|blob:/);
    expect(Object.keys(SECURITY_HEADERS)).toEqual(['Content-Security-Policy', 'Referrer-Policy', 'X-Content-Type-Options', 'Permissions-Policy']);
  });
});

describe('v1.4 — chart data shared by the page and the PDF', () => {
  const persona = (id: string) => {
    const p = calibrationPersonas.find((x) => x.id === id);
    if (p === undefined) throw new Error(id);
    return p.input;
  };
  it('draws the fix-plan outline only when the report shows a fix plan', () => {
    const median = persona('median');
    const m = maturityChartData(computeReadiness(median), median, assessMaturity(median.rubricAnswers));
    expect(m.axes.map((a) => a.label)).toEqual(['Data', 'Integration', 'Process', 'Governance', 'Talent', 'Strategy', 'Culture']);
    expect(m.axes.map((a) => [a.score, a.level])).toEqual([[45, 2], [60, 3], [50, 3], [35, 2], [65, 3], [55, 2], [30, 2]]);
    expect(m.after?.dimensionId).toBe('D1');
    expect(m.after?.scores).toEqual({ D1: 75, D2: 60, D3: 50, D4: 35, D5: 65, D6: 55, D7: 30 });
    expect(m.after?.path.levelAfter).toBe(4);
    // The strong bank's ranking is flat: no fix plan, so no outline.
    const strong = persona('strong');
    expect(isFlatSensitivity(computeReadiness(strong))).toBe(true);
    expect(maturityChartData(computeReadiness(strong), strong, assessMaturity(strong.rubricAnswers)).after).toBeNull();
  });
  it('places the seven axes clockwise from the top', () => {
    const [x0, y0] = axisPoint(0, 0, 100, 0, 100);
    expect(x0).toBeCloseTo(0, 10);
    expect(y0).toBeCloseTo(-100, 10);
    expect(axisPoint(0, 0, 100, 1, 100)[0]).toBeGreaterThan(0);
    expect(labelAnchor(0)).toBe('middle');
    expect(labelAnchor(1)).toBe('start');
    expect(labelAnchor(6)).toBe('end');
  });
  it('marks capped dimensions for the hollow vertex and the screen-reader table', () => {
    const median = persona('median');
    const capped = { ...median, rubricAnswers: { ...median.rubricAnswers, '1.1': 5, '1.2': 5, '1.3': 5, '1.4': 0 } } as const;
    const m = maturityChartData(computeReadiness(capped), capped, assessMaturity(capped.rubricAnswers));
    const d1 = m.axes.find((a) => a.id === 'D1');
    expect(d1 && [d1.capped, d1.level, d1.levelByPoints]).toEqual([true, 2, 4]);
    expect(d1 && axisLevelText(d1)).toBe('Level 2 — Emerging, capped from Level 4');
    expect(m.axes.filter((a) => a.capped).map((a) => a.id)).toEqual(['D1', 'D6']);
    expect(RING_LEGEND).toBe('75/100: Level 4 score threshold');
    expect(CAPPED_LEGEND).toBe('Capped: one answer limits the level');
  });
});

