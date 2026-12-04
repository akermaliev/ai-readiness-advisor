# Manual live run against the real Anthropic API, in a real browser against the production
# preview. Costs real tokens on your key, so it is run by hand only: it is not part of
# `npm test`, CI or the GitHub workflow.
#
# For each case (strong preset, median preset, the capped case: median with D1 = 5,5,5,0) it
# types the key into the app's key field as a user would, picks Claude Sonnet 5.5, generates
# the recommendations, waits for the result, then saves a full-page screenshot and the PDF as
# e2e/screenshots/live-<case>.png / .pdf, and reports its checks.
#
# Key safety:
#   - The key is read from .env.local (ANTHROPIC_API_KEY=...) by this script and nothing else.
#   - It is never printed, logged or written: every line this script prints passes through
#     `say`, which masks the key if it ever appears; errors are reported as masked messages.
#   - No Playwright tracing, no video, no request listeners (so no headers are ever logged).
#     DEBUG/PWDEBUG are removed from the environment so Playwright's API log cannot echo input.
#   - The key field is cleared before any screenshot (it is also type=password, checked).
#   - The PDF is checked to not contain the key.
#
# Run (after `npm run build`; uses the preview on :4173, or starts one if none is running):
#   pip install playwright && playwright install chromium
#   python e2e/live_run.py [--url http://localhost:4173/] [--cases strong,median,capped]
import argparse, os, re, shutil, subprocess, sys, time, urllib.request

for var in ('DEBUG', 'PWDEBUG', 'PW_TEST_DEBUG'):
    os.environ.pop(var, None)

from playwright.sync_api import sync_playwright, expect  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'e2e', 'screenshots')
MODEL_ID = 'claude-sonnet-5-5'
PRESETS = {'strong': 'Strong — regional bank operations', 'median': 'Realistic median — mid-market manufacturer'}
CAPPED_D1 = ['Integrated system with a defined schema', 'Yes, documented and enforced', 'Yes, plus ad-hoc query access', 'Never checked']
RESULT_TIMEOUT_MS = 300_000

_KEY = ''


def say(*parts):
    """The only way this script prints. Masks the key should it ever appear in a message."""
    text = ' '.join(str(p) for p in parts)
    if _KEY:
        text = text.replace(_KEY, '***')
    print(text, flush=True)


def read_key():
    """Reads ANTHROPIC_API_KEY from .env.local with a tiny parser. Never echoes the value."""
    path = os.path.join(ROOT, '.env.local')
    if not os.path.exists(path):
        return ''
    with open(path, encoding='utf-8') as f:
        for raw in f:
            line = raw.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            name, value = line.split('=', 1)
            if name.strip().removeprefix('export ').strip() == 'ANTHROPIC_API_KEY':
                return value.strip().strip('"').strip("'")
    return ''


def topic_labels():
    """The question topic labels, read from the app's question bank (read-only)."""
    src = open(os.path.join(ROOT, 'src', 'data', 'questionBank.ts'), encoding='utf-8').read()
    return dict(re.findall(r"id: '(\d\.\d)',\s*dimension: 'D\d',\s*topic: '([^']+)'", src))


def reachable(url):
    try:
        with urllib.request.urlopen(url, timeout=2) as r:
            return r.status == 200
    except Exception:
        return False


def ensure_preview(url):
    """Uses a running preview, or starts `npm run preview` on 4173 and returns its process."""
    if reachable(url):
        return None
    npm = shutil.which('npm') or 'npm'
    proc = subprocess.Popen([npm, 'run', 'preview', '--', '--port', '4173', '--strictPort'], cwd=ROOT,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, shell=os.name == 'nt')
    for _ in range(60):
        if reachable(url):
            return proc
        time.sleep(0.5)
    stop_preview(proc)
    raise RuntimeError(f'preview did not start at {url}; run `npm run build` first')


def stop_preview(proc):
    """Stops a preview this script started, child processes included (npm -> node on Windows)."""
    if os.name == 'nt':
        subprocess.run(['taskkill', '/T', '/F', '/PID', str(proc.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        proc.terminate()


def open_report(browser, url, case):
    ctx = browser.new_context(viewport={'width': 1100, 'height': 1000}, accept_downloads=True)
    page = ctx.new_page()
    page.goto(url)
    page.get_by_test_id('acknowledge').check()
    page.get_by_role('button', name='Start the assessment').click()
    page.get_by_role('button', name=PRESETS['strong' if case == 'strong' else 'median']).click()
    if case == 'capped':
        page.get_by_role('button', name='Back to the rubric').click()           # D7
        for _ in range(6):
            page.get_by_role('button', name='Back').click()                    # D6 ... D1
        expect(page.get_by_role('heading', level=1)).to_contain_text('D1')
        fs = page.locator('fieldset')
        for i, label in enumerate(CAPPED_D1):
            fs.nth(i).get_by_label(label, exact=True).check()
        for _ in range(7):
            page.get_by_role('button', name='Continue').click()                # D2 ... D7, problem
    page.get_by_role('button', name='See my assessment').click()
    expect(page.get_by_test_id('report')).to_be_visible()
    return ctx, page


def enter_key(page):
    """Types the key into the app's key field, keystroke by keystroke, as a user would."""
    field = page.locator('#api-key')
    try:
        field.click()
        field.press_sequentially(_KEY)
    except Exception:
        raise RuntimeError('could not type into the key field') from None  # never surface the call's arguments
    return field


def model_texts(page):
    """Text the model wrote: prerequisite, pilot title/rationale/measures/goal note, deferrals, its use cases and acknowledgements."""
    sel = [
        '[data-testid=roadmap-step-1] div.space-y-2 > p.text-ink',
        '[data-testid=roadmap-step-2] h4',
        '[data-testid=roadmap-step-2] div.space-y-2 > p.text-ink-2',
        '[data-testid=pilot-success]', '[data-testid=pilot-stop]', '[data-testid=goal-note]',
        '[data-testid=deferral]', '[data-testid=use-case]', '[data-testid=blocked-acknowledged]',
    ]
    return [t for s in sel for t in page.locator(s).all_text_contents()]


def run_case(browser, url, case, labels):
    results = []

    def check(name, cond, detail=''):
        results.append(bool(cond))
        say(('PASS ' if cond else 'FAIL ') + f'[{case}] {name}' + (f' -- {detail}' if detail else ''))

    ctx, page = open_report(browser, url, case)
    try:
        field = enter_key(page)
        check('key field is type=password', field.get_attribute('type') == 'password')
        page.locator('#model').select_option(MODEL_ID)
        page.get_by_role('button', name='Generate recommendations').click()

        live = page.get_by_text(f'Generated by {MODEL_ID} for your answers')
        fallback = page.get_by_text('not generated for your answers')
        failed = page.get_by_text('The request failed')
        expect(live.or_(fallback).or_(failed).first).to_be_visible(timeout=RESULT_TIMEOUT_MS)

        # Clear the key before anything is captured.
        field.fill('')
        check('key field cleared before screenshots', field.input_value() == '')

        recs = page.get_by_test_id('recommendations')
        is_live = live.count() > 0
        check('the model\'s roadmap rendered (not the offline fallback, not an error)', is_live and page.get_by_test_id('roadmap').count() == 1,
              'fallback shown' if fallback.count() else ('request failed' if failed.count() else ''))

        run = page.get_by_test_id('run-details')
        run_text = run.text_content() if run.count() else ''
        stops = re.findall(r'stop_reason (\S+)', run_text)
        retried = len(stops) > 1 or 'replaced on a second attempt' in recs.text_content()
        reported = page.get_by_test_id('reply-problems').count() > 0 or 'replaced on a second attempt' in recs.text_content()
        check('no retry, or a reported retry', (not retried) or reported, f'replies: {len(stops)}' + (', retry reported' if retried and reported else ''))
        check('stop_reason is not max_tokens', stops and 'max_tokens' not in stops, f'stop_reason: {", ".join(stops) or "none shown"}')

        texts = model_texts(page) if is_live else []
        level_hits = [t for t in texts if re.search(r'\bLevel\b|\blevel\s*\d', t)]
        check('no "Level"/"level N" in the model-written sections', is_live and not level_hits, '; '.join(h[:100] for h in level_hits[:3]))

        step1 = page.get_by_test_id('roadmap-step-1')
        # The heading carries a screen-reader-only "Step 1: " prefix; compare the visible title.
        step1_title = re.sub(r'^Step \d+:\s*', '', step1.locator('h4').text_content() if step1.count() else '')
        step1_text = step1.text_content() if step1.count() else ''
        prereq = ' '.join(step1.locator('div.space-y-2 > p.text-ink').all_text_contents())  # the model's prerequisite
        unlock_lines = page.get_by_test_id('deferral-unlock').all_text_contents()

        if case == 'strong':
            gap_words = r'\b(gap|gaps|lack|lacks|lacking|missing|weak|weakness|improve|close|raise|below|insufficient|need|needs)\b'
            q42 = [s for t in texts + [step1_text] for s in re.split(r'(?<=[.;!?])\s+', t)
                   if re.search(r'Q?4\.2\b|documented controls', s, re.I) and re.search(gap_words, s, re.I)]
            q42 += [u for u in unlock_lines if 'Q4.2' in u]
            check('nothing treats Q4.2 "documented controls" as a gap', is_live and not q42, '; '.join(s[:120] for s in q42[:3]))
            check('prerequisite optional or absent (flat ranking)', step1_title.startswith('Optional groundwork') or step1_title == 'Nothing to close first', step1_title)
        if case == 'median':
            check('step 1 names D1', step1_title == 'Close this gap first' and 'D1 Data maturity & accessibility' in prereq, f'{step1_title}: {prereq[:100]}')
            items = [m for line in unlock_lines for m in re.findall(r'Q(\d\.\d)(.*?)\(now:', line)]
            ok = items and all(m[1].strip() == labels.get(m[0]) for m in items)
            check('"Waits on" lines show topic labels', ok, f'{len(items)} item(s)' if items else 'no "Waits on" line rendered')
        if case == 'capped':
            check('step 1 names D7', step1_title == 'Close this gap first' and 'D7 Culture & change readiness' in prereq, f'{step1_title}: {prereq[:100]}')

        page.screenshot(path=os.path.join(SHOTS, f'live-{case}.png'), full_page=True)
        with page.expect_download() as dl:
            page.get_by_role('button', name='Download PDF').click()
        pdf_path = os.path.join(SHOTS, f'live-{case}.pdf')
        dl.value.save_as(pdf_path)
        raw = open(pdf_path, 'rb').read()
        check('key absent from the PDF bytes', _KEY.encode() not in raw)
        say(f'      saved {os.path.relpath(os.path.join(SHOTS, f"live-{case}"), ROOT)}.png and .pdf')
    finally:
        ctx.close()
    return results


def main():
    global _KEY
    ap = argparse.ArgumentParser(description='Manual live run (real API calls, real cost).')
    ap.add_argument('--url', default='http://localhost:4173/')
    ap.add_argument('--cases', default='strong,median,capped')
    args = ap.parse_args()

    _KEY = read_key()
    if not _KEY:
        say('ANTHROPIC_API_KEY is not set in .env.local; nothing was run.')
        return 2
    cases = [c.strip() for c in args.cases.split(',') if c.strip()]
    unknown = [c for c in cases if c not in ('strong', 'median', 'capped')]
    if unknown:
        say(f'unknown case(s): {", ".join(unknown)}')
        return 2
    os.makedirs(SHOTS, exist_ok=True)
    labels = topic_labels()

    proc = ensure_preview(args.url)
    results = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            try:
                for case in cases:
                    say(f'--- {case} ---')
                    results += run_case(browser, args.url, case, labels)
            finally:
                browser.close()
    finally:
        if proc is not None:
            stop_preview(proc)
    passed = sum(results)
    say(f'\n{passed}/{len(results)} checks passed')
    return 0 if passed == len(results) else 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except SystemExit:
        raise
    except BaseException as e:  # report masked, without a traceback that could carry values
        say(f'ERROR {type(e).__name__}: {e}')
        sys.exit(1)
