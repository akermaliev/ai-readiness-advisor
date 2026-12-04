# Stage 4 acceptance test: the deterministic report renders with the network cut.
#
# Walks the full intake by clicking (profile, D1-D7: all 28 questions, problem statement),
# turns the browser offline BEFORE pressing submit, then checks every report section renders,
# the headline numbers match the engine, and no network request is even attempted.
#
# v1.4 also: the report leads with the maturity profile (seven-sided chart, pattern, basis
# label) and the dimension cards; the fix-plan outline is drawn only when there is a fix plan;
# a made-up capped case shows its cap line. v1.4 review fixes: no "Level 4" text inside the chart
# (the legend names the 75 ring), hollow amber vertices for capped dimensions with their own legend
# entry, the new empty-list text on the cards, the shortfall line's wording, and "Fix this first"
# ranked by the Level 4 fix plan (a capped D1 at 75 is now listed). Screenshots at 900 px and 390 px for visual review:
# the manual walk, each preset, the capped case and the flat-ranking case.
#
# Run:
#   npm run build
#   python -m http.server 8765 --directory dist        (in one terminal)
#   pip install playwright && playwright install chromium
#   python e2e/offline_report.py http://localhost:8765/index.html e2e/screenshots
import os
import sys
from playwright.sync_api import sync_playwright, expect

def start(page):
    """v1.2: every session starts on the landing page; acknowledge and start."""
    page.get_by_test_id('acknowledge').check()
    page.get_by_role('button', name='Start the assessment').click()

URL = sys.argv[1]
SHOTS = sys.argv[2]
os.makedirs(SHOTS, exist_ok=True)

ANSWERS = {
  'D1': ['A database or SaaS system', 'Partly, one domain only', 'Only pre-built reports', 'Checked when something breaks'],
  'D2': ['Some systems, inconsistently', 'Modern on-prem or hybrid', 'Mostly consistent, some legacy gaps', 'Separately only'],
  'D3': ['Partially documented', 'Broadly similar', 'Measured occasionally', 'Known informally'],
  # Fifth D4 answer is the unscored impact-assessment question (v1.1, issue 9).
  'D4': ['Draft or informal', 'Minimal sensitive data', 'None', 'Partially, with effort', 'No'],
  'D5': ['An existing IT/ops team', 'Some data/analytics capability', 'Tried, stalled', 'Buy or partner: a vendor tool, or in-house plus external expertise'],
  'D6': ['Named and engaged', 'Approved for a pilot', 'Specific but unmeasured', 'Not considered'],
  'D7': ['Informally, no specifics', 'Individuals, unofficially', 'Raised with managers, no follow-up', 'Adopted slowly after pushback'],
}
PRESETS = {'weak': 'Weak — regional retailer', 'median': 'Realistic median — mid-market manufacturer', 'strong': 'Strong — regional bank operations'}
OVERFLOW = '() => document.documentElement.scrollWidth - document.documentElement.clientWidth'

def preset_report(browser, preset, width, dark=False):
    pg = browser.new_context(viewport={'width': width, 'height': 1000}, color_scheme='dark' if dark else 'light').new_page()
    pg.goto(URL); start(pg)
    pg.get_by_role('button', name=PRESETS[preset]).click()
    pg.get_by_role('button', name='See my assessment').click()
    expect(pg.get_by_test_id('report')).to_be_visible()
    return pg

def shoot_report(pg, name):
    """Full page, plus the maturity section and the dimension cards on their own, for review."""
    pg.screenshot(path=f'{SHOTS}/{name}.png', full_page=True)
    pg.locator('[data-testid=report] > section').nth(0).screenshot(path=f'{SHOTS}/{name}-profile.png')
    pg.locator('[data-testid=report] > section').nth(1).screenshot(path=f'{SHOTS}/{name}-cards.png')
results = []
def check(name, cond):
    results.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name)

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 900, 'height': 1000})
    page = ctx.new_page()
    requests_after_offline = []
    offline = {'on': False}
    page.on('request', lambda r: requests_after_offline.append(r.url) if offline['on'] else None)
    console_errors = []
    page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: console_errors.append(str(e)))

    page.goto(URL)
    start(page)
    cont = page.get_by_role('button', name='Continue')
    check('Continue disabled before profile answered', cont.is_disabled())
    page.get_by_label('Manufacturing & Logistics').check()
    check('Continue still disabled with size missing', cont.is_disabled())
    page.get_by_label('50-250', exact=True).check()
    check('Continue enabled once profile complete', cont.is_enabled())
    cont.click()

    answered = 0
    for dim, labels in ANSWERS.items():
        expect(page.get_by_role('heading', level=1)).to_contain_text(dim)
        fieldsets = page.locator('fieldset')
        check(f'{dim}: blocked before answering', cont.is_disabled())
        n = len(labels)
        check(f'{dim}: {n} questions shown', fieldsets.count() == n)
        for i, label in enumerate(labels):
            fieldsets.nth(i).get_by_label(label, exact=True).check()
            if i < n - 1:
                check(f'{dim}: still blocked after {i+1}/{n}', cont.is_disabled())
        check(f'{dim}: unblocked after {n}/{n}', cont.is_enabled())
        answered += 4
        if dim == 'D7':
            check('D7 step is "Culture & change readiness", step 8 of 8', 'Culture & change readiness' in page.get_by_role('heading', level=1).inner_text() and page.get_by_text('step 8 of 8').count() == 1)
            page.wait_for_timeout(400)  # let the button's color transition finish before the screenshot
            page.screenshot(path=f'{SHOTS}/walk-900-d7-step.png', full_page=True)
        if dim == 'D4':
            check('D4: impact-assessment question marked "Not scored"', page.get_by_test_id('impact-assessment').get_by_text('Not scored', exact=True).count() == 1)
        cont.click()

    expect(page.get_by_role('heading', level=1)).to_have_text('What do you want from AI?')
    check(f'Manual walk answered all 28 scored questions ({answered})', answered == 28)
    check('Problem screen has no step counter', page.get_by_text('step 9').count() == 0 and page.get_by_text('of 8').count() == 0)
    submit = page.get_by_role('button', name='See my assessment')
    check('Submit blocked before intent answered', submit.is_disabled())
    page.get_by_label('Forecasting & planning').check()
    page.get_by_label('Sales & marketing').check()
    check('Back-office nudge note shown for sales & marketing', page.get_by_text('back-office alternative').count() > 0)
    check('Submit enabled', submit.is_enabled())
    page.screenshot(path=f'{SHOTS}/1-problem-screen.png', full_page=True)

    # ---- cut the network, then submit ----
    ctx.set_offline(True)
    offline['on'] = True
    submit.click()

    report = page.get_by_test_id('report')
    expect(report).to_be_visible()
    check('Headline geometric = 48', page.get_by_test_id('score-geometric').inner_text() == '48')
    check('Arithmetic = 49', page.get_by_test_id('score-arithmetic').inner_text() == '49')
    check('Band = Operational-capable', page.get_by_text('Operational-capable', exact=True).count() >= 1)
    check('Disclaimer line visible', page.get_by_test_id('disclaimer').is_visible())
    for title in ['Maturity profile', 'Dimensions', 'Readiness band and score', 'Diagnostics', 'Gates', 'How much the weights matter']:
        check(f'Section rendered: {title}', page.get_by_role('heading', name=title, exact=True).is_visible())
    # The deterministic report's own sections; the optional Recommendations section below it is not one.
    headings = [h.inner_text() for h in page.locator('section:not([data-testid=recommendations]):not([data-testid=save-report]) h2').all()]
    check(f'v1.4 section order: maturity profile, dimensions, then band and score {headings}', headings == [
        'Maturity profile', 'Dimensions', 'Readiness band and score', 'Diagnostics', 'Gates', 'How much the weights matter'])
    # ---- v1.4 maturity profile ----
    chart = page.get_by_test_id('maturity-chart')
    svg_text = chart.locator('svg[role=img]').text_content() if chart.count() else ''
    check('Chart: seven short axis labels', all(l in svg_text for l in ['Data', 'Integration', 'Process', 'Governance', 'Talent', 'Strategy', 'Culture']))
    check('Chart: a value at each vertex (median 45 60 50 35 65 55 30)', all(v in svg_text for v in ['45', '60', '50', '35', '65', '55', '30']))
    check('Chart: dashed ring at 75, no "Level 4" text inside the chart', page.get_by_test_id('chart-level-ring').get_attribute('stroke-dasharray') is not None and 'Level 4' not in svg_text.replace(chart.locator('svg[role=img] title').text_content(), ''))
    check('Chart legend: "75/100: Level 4 score threshold"', '75/100: Level 4 score threshold' in page.get_by_test_id('chart-legend').inner_text())
    check('Chart: median D6 (capped by Q6.4) has the one hollow amber vertex', page.get_by_test_id('chart-capped-vertex').count() == 1 and 'fill-panel' in page.get_by_test_id('chart-capped-vertex').get_attribute('class') and 'stroke-warning-strong' in page.get_by_test_id('chart-capped-vertex').get_attribute('class'))
    check('Chart legend: "Capped: one answer limits the level"', page.get_by_test_id('chart-capped-legend').inner_text().strip() == 'Capped: one answer limits the level')
    check('Chart: fix-plan outline drawn (median has a fix plan: D1), dashed, no fill', page.get_by_test_id('chart-after').count() == 1 and page.get_by_test_id('chart-after').get_attribute('stroke-dasharray') is not None and 'fill-none' in page.get_by_test_id('chart-after').get_attribute('class'))
    check('Chart legend: "After the fix-first dimension reaches Level 4"', page.get_by_test_id('chart-after-legend').inner_text().strip() == 'After the fix-first dimension reaches Level 4')
    rows = page.get_by_test_id('chart-table').locator('tbody tr')
    check('Chart: screen-reader table lists 7 dimensions with score and level', rows.count() == 7 and 'Level 2 — Emerging' in rows.nth(0).inner_text() and '45' in rows.nth(0).inner_text())
    check('Chart: screen-reader table says D6 is capped, and the title explains the hollow dots', 'Level 2 — Emerging, capped from Level 3' in rows.nth(5).text_content() and 'capped from' not in rows.nth(0).text_content()
          and 'Hollow amber dots' in chart.locator('svg[role=img] title').text_content() and 'Level 4 score threshold' in chart.locator('svg[role=img] title').text_content())
    check('Pattern: "Even at Level 2" with its sentence', page.get_by_test_id('pattern-label').inner_text() == 'Even at Level 2' and 'within one level' in page.get_by_test_id('pattern-description').inner_text())
    check('Label: "Levels estimated from unverified self-report"', page.get_by_test_id('maturity-basis').inner_text() == 'Levels estimated from unverified self-report')
    check('Methodology v1.4 shown', page.get_by_test_id('methodology-version').inner_text() == 'Methodology v1.4')
    cards = page.get_by_test_id('dimension-cards').locator(':scope > li')
    check('7 dimension cards, D1 to D7', cards.count() == 7 and 'Culture & change readiness' in cards.nth(6).inner_text())
    d1 = page.get_by_test_id('dimension-card-D1')
    check('D1 card: score, level, strengths, gaps, contribution', '45/100' in d1.inner_text() and d1.get_by_test_id('dimension-level').inner_text() == 'Level 2 — Emerging'
          and d1.get_by_test_id('dimension-strengths').count() == 1 and 'Q1.4 Data quality checks: "Checked when something breaks"' in d1.get_by_test_id('dimension-gaps').inner_text() and 'pts' in d1.inner_text())
    check('D1 card, no top answers: "No answers at the top option"', d1.get_by_test_id('dimension-strengths').inner_text().strip() == 'No answers at the top option')
    check('No card says "none"', all('none' not in t for t in page.get_by_test_id('dimension-cards').locator('[data-testid=dimension-strengths], [data-testid=dimension-gaps]').all_inner_texts()))
    check('D6 card shows its cap line (Q6.4 = 0)', page.get_by_test_id('dimension-card-D6').get_by_test_id('dimension-cap').inner_text() == 'Level 2 — capped from Level 3 because Q6.4 Freed-up time scored 0 (needs 1)')
    check('Uncapped cards show no cap line', page.get_by_test_id('dimension-cap').count() == 1)
    secs = page.locator('[data-testid=report] > section')
    # text_content, not inner_text: the Diagnostics label is uppercased by CSS.
    check('Largest weighted shortfall stated once, in Diagnostics only (not in the band and score section)',
          'Largest weighted shortfall' not in secs.nth(2).text_content() and secs.nth(3).text_content().count('Largest weighted shortfall') == 1
          and 'Data maturity & accessibility' in secs.nth(3).text_content() and 'Held back' not in report.inner_text())
    first = page.get_by_test_id('sensitivity-list').locator('li').first.inner_text()
    check(f'Fix this first: D1 first, its Level 4 fix plan worth 48 -> 55 (+7) ({first})', 'Data maturity & accessibility' in first and '55' in first and '(+7)' in first)
    check('Fix this first explains the Level 4 fix plan', 'below Level 4 up to it' in report.inner_text())
    check('Gate G-U? / G-M? evaluated (list or pass note)', page.get_by_text('checked and passed').count() + page.get_by_test_id('gate-list').count() >= 1)
    check('G-U5 fires: minimal sensitive data, no impact assessment (issue 9, ruling 6)', 'G-U5' in report.inner_text())
    check('Unscored answer did not move the score (still 48)', page.get_by_test_id('score-geometric').inner_text() == '48')
    check('No floor note when no dimension is 0', page.get_by_test_id('floor-note').count() == 0)
    check('Cross-profile line present', 'depending on which industry profile' in page.get_by_test_id('cross-profile-line').inner_text()
          or 'under every industry profile' in page.get_by_test_id('cross-profile-line').inner_text())
    page.wait_for_timeout(1500)
    check(f'Zero network requests attempted after going offline ({len(requests_after_offline)})', len(requests_after_offline) == 0)
    check(f'No console errors ({console_errors[:3]})', len(console_errors) == 0)
    shoot_report(page, 'walk-900-report')

    # ---- the same manual walk at phone width (390 px) ----
    mp = browser.new_context(viewport={'width': 390, 'height': 900}).new_page(); mp.goto(URL); start(mp)
    mp.get_by_label('Manufacturing & Logistics').check(); mp.get_by_label('50-250', exact=True).check()
    mp.get_by_role('button', name='Continue').click()
    for dim, labels in ANSWERS.items():
        fs = mp.locator('fieldset')
        for i, label in enumerate(labels): fs.nth(i).get_by_label(label, exact=True).check()
        if dim == 'D7':
            mp.wait_for_timeout(400)
            mp.screenshot(path=f'{SHOTS}/walk-390-d7-step.png', full_page=True)
        mp.get_by_role('button', name='Continue').click()
    mp.get_by_label('Forecasting & planning').check(); mp.get_by_label('Sales & marketing').check()
    mp.get_by_role('button', name='See my assessment').click()
    check('390 px manual walk: same headline (48)', mp.get_by_test_id('score-geometric').inner_text() == '48')
    check(f'390 px manual walk report: no horizontal scroll ({mp.evaluate(OVERFLOW)})', mp.evaluate(OVERFLOW) <= 0)
    shoot_report(mp, 'walk-390-report')

    # ---- each preset at 900 and 390 px; the expected pattern per persona ----
    patterns = {'weak': 'Early across the board', 'median': 'Even at Level 2', 'strong': 'Uneven'}
    for preset, label in patterns.items():
        for w in (900, 390):
            pp = preset_report(browser, preset, w)
            check(f'{preset} at {w} px: pattern "{label}"', pp.get_by_test_id('pattern-label').inner_text() == label)
            check(f'{preset} at {w} px: no horizontal scroll', pp.evaluate(OVERFLOW) <= 0)
            shoot_report(pp, f'preset-{preset}-{w}')
            pp.context.close()

    # dark-mode render for visual QA
    dp = preset_report(browser, 'weak', 900, dark=True)
    dp.screenshot(path=f'{SHOTS}/3-report-weak-dark.png', full_page=True)
    dp.context.close()

    # strong persona: the flat fix-first ranking (four moves, +1 each) is qualified (issue 2), and the
    # chart draws no fix-plan outline because there is no fix plan (v1.4)
    for w in (900, 390):
        sp = preset_report(browser, 'strong', w)
        check(f'Strong persona at {w} px: flat ranking qualified', sp.get_by_test_id('flat-sensitivity').count() == 1)
        check(f'Strong persona at {w} px (flat): no second polygon and no legend entry for it', sp.get_by_test_id('chart-after').count() == 0 and sp.get_by_test_id('chart-after-legend').count() == 0)
        check(f'Strong persona at {w} px: nothing capped, so no hollow vertex and no capped legend', sp.get_by_test_id('chart-capped-vertex').count() == 0 and sp.get_by_test_id('chart-capped-legend').count() == 0)
        shoot_report(sp, f'flat-strong-{w}')
        sp.context.close()
    check('Median walk: no flat qualifier (+7 top move)', page.get_by_test_id('flat-sensitivity').count() == 0)

    # made-up capped case: median preset with D1 answered 5,5,5,0 (15/20 points, Level 4 by points)
    for w in (900, 390):
        cp = browser.new_context(viewport={'width': w, 'height': 1000}).new_page(); cp.goto(URL); start(cp)
        cp.get_by_role('button', name=PRESETS['median']).click()
        cp.get_by_role('button', name='Back to the rubric').click()            # D7
        for _ in range(6): cp.get_by_role('button', name='Back').click()       # D6 ... D1
        expect(cp.get_by_role('heading', level=1)).to_contain_text('D1')
        cfs = cp.locator('fieldset')
        for i, label in enumerate(['Integrated system with a defined schema', 'Yes, documented and enforced', 'Yes, plus ad-hoc query access', 'Never checked']):
            cfs.nth(i).get_by_label(label, exact=True).check()
        for _ in range(7): cp.get_by_role('button', name='Continue').click()   # D2 ... D7, problem
        cp.get_by_role('button', name='See my assessment').click()
        cap = cp.get_by_test_id('dimension-card-D1').get_by_test_id('dimension-cap')
        check(f'Capped case at {w} px: "Level 2 — capped from Level 4 because Q1.4 Data quality checks scored 0 (needs 2)"', cap.count() == 1 and cap.inner_text() == 'Level 2 — capped from Level 4 because Q1.4 Data quality checks scored 0 (needs 2)')
        check(f'Capped case at {w} px: D1 card shows 75/100 and Level 2', '75/100' in cp.get_by_test_id('dimension-card-D1').inner_text() and cp.get_by_test_id('dimension-card-D1').get_by_test_id('dimension-level').inner_text() == 'Level 2 — Emerging')
        check(f'Capped case at {w} px: hollow vertices on D1 and D6, and the capped legend', cp.get_by_test_id('chart-capped-vertex').count() == 2 and cp.get_by_test_id('chart-capped-legend').count() == 1)
        moves = cp.get_by_test_id('sensitivity-list').locator('li').all_inner_texts()
        d1_move = next((m for m in moves if 'Data maturity & accessibility' in m), '')
        check(f'Capped case at {w} px: D1 (75, capped) now ranks, +3; D7 still first, +6 ({moves[:1]} / {d1_move})', '(+3)' in d1_move and moves and 'Culture & change readiness' in moves[0] and '(+6)' in moves[0])
        check(f'Capped case at {w} px: no horizontal scroll', cp.evaluate(OVERFLOW) <= 0)
        shoot_report(cp, f'capped-d1-{w}')
        cp.context.close()

    # spec ruling 1: a dimension at 0 is named, and the headline is called floor-dominated
    zp = browser.new_context(viewport={'width': 900, 'height': 1000}).new_page(); zp.goto(URL); start(zp)
    zp.get_by_role('button', name='Weak — regional retailer').click()
    zp.get_by_role('button', name='Back to the rubric').click()   # D7
    zp.get_by_role('button', name='Back').click()                 # D6
    zp.get_by_role('button', name='Back').click()                 # D5
    zp.get_by_role('button', name='Back').click()                 # D4
    expect(zp.get_by_role('heading', level=1)).to_contain_text('D4')
    zfs = zp.locator('fieldset')
    for i, label in enumerate(['No', 'Yes, heavily, no controls mapped', 'None', 'No']):
        zfs.nth(i).get_by_label(label, exact=True).check()
    for _ in range(4):                                            # D5, D6, D7, problem
        zp.get_by_role('button', name='Continue').click()
    zp.get_by_role('button', name='See my assessment').click()
    note = zp.get_by_test_id('floor-note')
    check('Zero dimension: floor note shown', note.count() == 1)
    check('...naming D4 Governance & compliance', zp.get_by_text('D4 Governance & compliance scores 0, so the floor sets your headline').count() == 1)
    zp.screenshot(path=f'{SHOTS}/7-floor-note.png', full_page=False)
    browser.close()

failed = [n for n, ok in results if not ok]
print(f'\n{len(results) - len(failed)}/{len(results)} checks passed')
sys.exit(1 if failed else 0)
