"""Screen checks: click through the web build at iPhone size with made-up data (no real
account), and fail if any behaviour we've built is missing. Fast (~1 min after the build).

Build:  EXPO_OFFLINE=1 EXPO_PUBLIC_SUPABASE_URL=https://demo.supabase.co \\
        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=demo npx expo export --platform web --output-dir /tmp/flow-web
Run:    python3 -I e2e/web/checks.py /tmp/flow-web [screenshot_dir]
        (uses $CHROME_PATH if set, otherwise Playwright's own Chromium)

Gestures on a real iPhone (sheets, native drag) are covered by the simulator tests instead.
"""
import datetime, functools, http.server, json, os, re, sys, threading, zoneinfo
from playwright.sync_api import sync_playwright

build = sys.argv[1]
shots = sys.argv[2] if len(sys.argv) > 2 else None
here = os.path.dirname(os.path.abspath(__file__))
APP_VERSION = re.search(r"APP_VERSION = '([^']+)'", open(os.path.join(here, '../../src/lib/version.ts')).read()).group(1)

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

handler = functools.partial(QuietHandler, directory=build)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8766), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

tz = zoneinfo.ZoneInfo('America/Los_Angeles')
now = datetime.datetime.now(tz).replace(hour=12, minute=0)
d = lambda n: (now + datetime.timedelta(days=n)).strftime('%Y-%m-%d')
iso = lambda n, h: (now.replace(hour=h, minute=5) + datetime.timedelta(days=n)).astimezone(datetime.timezone.utc).isoformat()
uid = '00000000-0000-0000-0000-000000000001'
tid = lambda i: f'00000000-0000-0000-0000-0000000000{i:02d}'

def task(i, title, due, done=None, notes=None, recurrence=None, parent=None, ended=None):
    return dict(id=tid(i), user_id=uid, title=title, notes=notes, due_date=due, completed_at=done, position=i,
                recurrence=recurrence, parent_id=tid(parent) if parent else None, ended_on=ended,
                created_at=iso(-3, 9), updated_at=iso(-3, 9))

tasks = [
    task(1, 'Call the dentist', d(-1)),
    task(2, 'Practice guitar', d(-30), recurrence={'kind': 'per_week', 'times': 5}),
    task(3, 'Grocery run', d(0)),
    task(4, 'Reply to Sam', d(0)),
    task(5, 'Morning walk', d(0), done=iso(0, 8)),
    task(6, 'Journal', d(0), done=iso(0, 7)),
    task(7, 'Plan weekend trip', None),
    task(8, 'Pay rent', d(1)),
    task(9, 'Brush teeth', d(-30), recurrence={'kind': 'daily'}),
    task(10, 'Old habit', d(-30), recurrence={'kind': 'daily'}, ended=d(-1)),
    task(11, 'Scales', None, parent=2),
    task(12, 'Equinox', None, parent=2),
]
completions = [dict(id='c1', user_id=uid, task_id=tid(11), day=d(0), completed_at=iso(0, 9)),
               dict(id='c2', user_id=uid, task_id=tid(10), day=d(-2), completed_at=iso(-2, 9))]
session = dict(access_token='x', refresh_token='y', token_type='bearer', expires_in=3600,
               expires_at=int(now.timestamp()) + 86400,
               user=dict(id=uid, email='tester@example.com', aud='authenticated', role='authenticated'))

failures = []
def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + (f' ({detail})' if detail and not ok else ''))
    if not ok: failures.append(name)

with sync_playwright() as p:
    exe = os.environ.get('CHROME_PATH')
    b = p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
    ctx = b.new_context(viewport={'width': 393, 'height': 852}, timezone_id='America/Los_Angeles')
    ctx.add_init_script(f"localStorage.setItem('sb-demo-auth-token', {json.dumps(json.dumps(session))})")
    writes = []
    def rest(r):
        if r.request.method == 'GET':
            rows = completions if 'task_completions' in r.request.url else tasks
            return r.fulfill(status=200, json=rows, headers={'access-control-allow-origin': '*'})
        writes.append((r.request.method, r.request.url, r.request.post_data))
        return r.fulfill(status=204, body='', headers={'access-control-allow-origin': '*'})
    ctx.route('**/demo.supabase.co/rest/v1/**', rest)
    ctx.route('**/demo.supabase.co/auth/v1/**', lambda r: r.fulfill(status=200, json=session['user']))
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:8766/')
    page.wait_for_timeout(2500)
    page.add_style_tag(content='*{user-select:none!important}')
    has = lambda t, exact=True: page.get_by_text(t, exact=exact).count() > 0
    snap = lambda name: shots and page.screenshot(path=f'{shots}/{name}.png')
    snap('1-today')

    # One day at a time, date as the title
    check('title is the date with "Today" under it', has('Today') and page.get_by_label(re.compile('Tap for Flow mode')).count() == 1)
    check('overdue task rolls onto today', has('Call the dentist') and has('Yesterday'))
    check("tomorrow's task is not on today's page", not has('Pay rent'))
    check('Someday section shows undated tasks', has('Plan weekend trip'))
    check('Done lists newest first', page.get_by_text('Morning walk').bounding_box()['y'] < page.get_by_text('Journal').bounding_box()['y'])
    check('repeating goal shows weekly progress', has('0 of 5 this week', exact=False) or has('of 5 this week', exact=False))
    check('daily task shows "Daily"', has('↻ Daily', exact=False))
    check('stopped repeating task is gone from today', not has('Old habit'))

    # Steps open under a parent
    page.get_by_text('Practice guitar').click(); page.wait_for_timeout(400)
    check('tapping a parent shows its steps', has('Scales') and has('Equinox') and has('Edit task & steps'))
    snap('2-steps-open')
    page.get_by_text('Practice guitar').click(); page.wait_for_timeout(300)

    # Day arrows
    page.get_by_label('Previous day').click(); page.wait_for_timeout(400)
    check('‹ goes to yesterday', has('Yesterday') and page.get_by_label('Back to today').count() == 1)
    page.get_by_label('Previous day').click(); page.wait_for_timeout(400)
    check('a stopped task still shows on days it was done (history kept)', has('Old habit'))
    page.get_by_label('Back to today').click(); page.wait_for_timeout(400)

    # Flow mode
    page.get_by_label(re.compile('Tap for Flow mode')).click(); page.wait_for_timeout(400)
    check('tapping the date switches to Flow mode', has('Flow') and has('Just what’s left today'))
    check('Flow mode hides Done and Someday', not has('Morning walk') and not has('Plan weekend trip'))
    snap('3-flow')
    page.get_by_label(re.compile('Tap to show everything')).click(); page.wait_for_timeout(400)

    # Drag to reorder: press, hold, move; saves a position and does not open the task
    writes.clear()
    box = page.get_by_text('Reply to Sam').bounding_box()
    x, y = box['x'] + 80, box['y'] + box['height'] / 2
    page.mouse.move(x, y); page.mouse.down(); page.wait_for_timeout(600)
    for i in range(1, 12):
        page.mouse.move(x, y - i * 8); page.wait_for_timeout(30)
    page.mouse.up(); page.wait_for_timeout(700)
    check('dragging a task saves its new order', any(m == 'PATCH' and 'position' in (body or '') for m, _, body in writes), str(writes))
    check('letting go of a drag does not also open the task', not has('Mark as done'))
    snap('4-after-drag')

    # Task screen: steps, repeat options, stop repeating
    page.get_by_text('Brush teeth').click(); page.wait_for_timeout(900)
    check('task screen has a Steps section', page.get_by_placeholder(re.compile('Add (a|another) step')).count() == 1)
    check('repeat options include Every day and Days a week', has('Every day') and has('Days a week'))
    check('repeating task offers Stop repeating', has('Stop repeating'))
    snap('5-task-screen')
    page.go_back(); page.wait_for_timeout(700)

    # Settings
    page.get_by_label('Settings').click(); page.wait_for_timeout(800)
    check('Settings has "New day starts at"', has('New day starts at') and has('4 AM'))
    check(f'Settings shows the update version ({APP_VERSION})', has(f'Flow {APP_VERSION}'))
    snap('6-settings')

    check('no errors in the app', not errors, '; '.join(errors[:3]))
    b.close()
srv.shutdown()

print(f'\n{len(failures)} failed' if failures else '\nAll screen checks passed')
sys.exit(1 if failures else 0)
