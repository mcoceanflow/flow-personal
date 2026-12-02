"""Look at the app without a phone: open the web build at iPhone size with fake tasks
(no real account or data) and save screenshots of key screens.

Build:  EXPO_OFFLINE=1 EXPO_PUBLIC_SUPABASE_URL=https://demo.supabase.co \
        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=demo npx expo export --platform web --output-dir /tmp/flow-web
Run:    python3 -I scripts/preview.py /tmp/flow-web /tmp/shots   (needs playwright + Chrome)

Web is close to, not identical to, iOS: use it for layout and flow, and leave feel to the phone."""
import json, sys, threading, functools, http.server, datetime, zoneinfo
from playwright.sync_api import sync_playwright

build, out = sys.argv[1], sys.argv[2]
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=build)
handler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

tz = zoneinfo.ZoneInfo('America/Los_Angeles')
now = datetime.datetime.now(tz)
d = lambda n: (now + datetime.timedelta(days=n)).strftime('%Y-%m-%d')
iso = lambda n, h: (now.replace(hour=h, minute=5) + datetime.timedelta(days=n)).astimezone(datetime.timezone.utc).isoformat()
uid = '00000000-0000-0000-0000-000000000001'
def task(i, title, due, done=None, notes=None, recurrence=None, parent=None):
    return dict(id=f'00000000-0000-0000-0000-0000000000{i:02d}', user_id=uid, title=title, notes=notes,
                due_date=due, completed_at=done, position=i, recurrence=recurrence,
                parent_id=f'00000000-0000-0000-0000-0000000000{parent:02d}' if parent else None,
                created_at=iso(-3, 9), updated_at=iso(-3, 9))
tasks = [
    task(1, 'Call the dentist', d(-1)),
    task(2, 'Practice guitar', d(-30), notes='Pentatonic scales, Equinox', recurrence={'kind': 'per_week', 'times': 5}),
    task(3, 'Grocery run', d(0)),
    task(4, 'Reply to Sam', d(0)),
    task(5, 'Stretch for 10 minutes', d(0)),
    task(6, 'Morning walk', d(0), done=iso(0, 8)),
    task(7, 'Journal', d(0), done=iso(0, 7)),
    task(8, 'Plan weekend trip', None),
    task(9, 'Pay rent', d(1)),
    task(10, 'Water plants', d(-1), done=iso(-1, 18)),
    task(11, 'Take out the trash', d(-7), recurrence={'kind': 'weekly', 'every': 1}),
    task(12, 'Exercise', d(-30), recurrence={'kind': 'per_week', 'times': 3}),
    task(13, 'Pentatonic scales', None, parent=2),
    task(14, 'Play Equinox', None, parent=2),
]
# Ticks of repeating tasks (yesterday) - only within this week if today isn't Monday.
completions = [
    dict(id='c1', user_id=uid, task_id=tasks[1]['id'], day=d(-1), completed_at=iso(-1, 19)),
    dict(id='c2', user_id=uid, task_id=tasks[11]['id'], day=d(-1), completed_at=iso(-1, 7)),
    dict(id='c3', user_id=uid, task_id=tasks[12]['id'], day=d(0), completed_at=iso(0, 9)),  # scales done today
]
session = dict(access_token='x', refresh_token='y', token_type='bearer', expires_in=3600,
               expires_at=int(now.timestamp()) + 86400,
               user=dict(id=uid, email='kevin@example.com', aud='authenticated', role='authenticated'))

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = b.new_context(viewport={'width': 393, 'height': 852}, device_scale_factor=2,
                        timezone_id='America/Los_Angeles', color_scheme='light')
    ctx.add_init_script(f"localStorage.setItem('sb-demo-auth-token', {json.dumps(json.dumps(session))})")
    def rest(r):
        rows = (completions if 'task_completions' in r.request.url else tasks) if r.request.method == 'GET' else []
        r.fulfill(status=200, json=rows, headers={'access-control-allow-origin': '*'})
    ctx.route('**/demo.supabase.co/rest/v1/**', rest)
    ctx.route('**/demo.supabase.co/auth/v1/**', lambda r: r.fulfill(status=200, json=session['user']))
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:8765/')
    page.wait_for_timeout(2500)
    page.screenshot(path=f'{out}/1-today.png')

    # Tap guitar open to show its steps, then open its task screen.
    page.get_by_text('Practice guitar').click(); page.wait_for_timeout(500)
    page.screenshot(path=f'{out}/1c-steps-open.png')
    page.get_by_text('Edit task & steps').click(); page.wait_for_timeout(800)
    page.screenshot(path=f'{out}/1d-steps-screen.png')
    page.go_back(); page.wait_for_timeout(800)
    page.get_by_text('Practice guitar').click(); page.wait_for_timeout(300)  # close it again

    # Open a repeating task to show the Repeat setting, then come back.
    page.get_by_text('Exercise', exact=True).click(); page.wait_for_timeout(800)
    page.screenshot(path=f'{out}/1b-repeat-setting.png')
    page.go_back(); page.wait_for_timeout(800)

    # Long-press "Reply to Sam" and drag it to the top.
    box = page.get_by_text('Reply to Sam').bounding_box()
    x, y = box['x'] + 60, box['y'] + box['height'] / 2
    page.mouse.move(x, y); page.mouse.down(); page.wait_for_timeout(600)
    for i in range(1, 16):
        page.mouse.move(x, y - i * 9); page.wait_for_timeout(30)
    page.screenshot(path=f'{out}/2-dragging.png')
    page.mouse.up(); page.wait_for_timeout(500)
    page.screenshot(path=f'{out}/3-after-drag.png')

    # Long-press "Practice guitar" and drag it down past two rows.
    box = page.get_by_text('Practice guitar').bounding_box()
    x, y = box['x'] + 60, box['y'] + box['height'] / 2
    page.mouse.move(x, y); page.mouse.down(); page.wait_for_timeout(600)
    for i in range(1, 21):
        page.mouse.move(x, y + i * 9); page.wait_for_timeout(30)
    page.screenshot(path=f'{out}/3b-dragging-down.png')
    page.mouse.up(); page.wait_for_timeout(600)
    page.screenshot(path=f'{out}/3c-after-drag-down.png')

    page.get_by_label('Previous day').click(); page.wait_for_timeout(400)
    page.screenshot(path=f'{out}/4-yesterday.png')
    page.get_by_label('Back to today').click(); page.wait_for_timeout(300)
    page.get_by_role('button', name='Tap for Flow mode').click(); page.wait_for_timeout(400)
    page.screenshot(path=f'{out}/5-flow.png')
    print('errors:', errors[:5])
    b.close()
srv.shutdown()
