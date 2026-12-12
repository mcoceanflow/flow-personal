"""Look at the app without a phone: open the web build at iPhone size with fake tasks
(no real account or data) and save screenshots of key screens.

Build:  EXPO_OFFLINE=1 EXPO_PUBLIC_SUPABASE_URL=https://demo.supabase.co \
        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=demo npx expo export --platform web --output-dir /tmp/flow-web
Run:    python3 -I scripts/preview.py /tmp/flow-web /tmp/shots   (needs playwright + Chrome)

Web is close to, not identical to, iOS: use it for layout and flow, and leave feel to the phone."""
import json, re, sys, threading, functools, http.server, datetime, zoneinfo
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
places = [dict(id=f'pl{i}', user_id=uid, name=n, address=None, latitude=None, longitude=None, maps_id=None,
               created_at=iso(-3, 9), updated_at=iso(-3, 9)) for i, n in enumerate(['Gym', 'Orpheum', 'Main St Dental'])]
place_ids = {p['name']: p['id'] for p in places}
def event(i, title, start, t=None, end=None, location=None, recurrence=None):
    return dict(id=f'e{i}', user_id=uid, title=title, notes=None, location=location, place_id=place_ids.get(location), start_date=start,
                start_time=t, end_time=end, recurrence=recurrence, ended_on=None,
                created_at=iso(-3, 9), updated_at=iso(-3, 9))
weekly = {'kind': 'weekly', 'every': 1}
events = [
    event(1, 'Personal training', d(0), '18:00:00', '19:00:00', 'Gym', weekly),
    event(2, 'Hamilton', d(9), '19:30:00', None, 'Orpheum'),
    event(3, 'Guitar lesson', d(-6), '17:00:00', '18:00:00', None, weekly),
    event(4, "Mom's birthday", d(4)),
    event(5, 'Dentist', d(1), '09:30:00', '10:30:00', 'Main St Dental'),
    event(6, 'Wicked', d(-400), '19:30:00', None, 'Orpheum'),
    event(7, 'The Book of Mormon', d(-120), '20:00:00', None, 'Orpheum'),
    event(8, 'Dear Evan Hansen', d(-30), '19:30:00', None, 'Orpheum'),
]
people = [
    dict(id='pp1', user_id=uid, name='Sam Lee', contact_id=None, created_at=iso(-2, 9), updated_at=iso(-2, 9)),
    dict(id='pp2', user_id=uid, name='Alex Kim', contact_id=None, created_at=iso(-2, 9), updated_at=iso(-2, 9)),
]
event_people = [
    dict(event_id='e2', person_id='pp1', user_id=uid, created_at=iso(-2, 9)),
    dict(event_id='e2', person_id='pp2', user_id=uid, created_at=iso(-2, 10)),
]
event_exceptions = [
    dict(id='x1', user_id=uid, event_id='e1', original_date=d(7), cancelled=False, date=d(8), start_time='18:00:00',
         end_time='19:00:00', title='Personal training', location='Gym', place_id='pl0', notes=None, created_at=iso(-1, 9), updated_at=iso(-1, 9)),
    dict(id='x2', user_id=uid, event_id='e3', original_date=d(1), cancelled=True, date=None, start_time=None,
         end_time=None, title=None, location=None, notes=None, created_at=iso(-1, 9), updated_at=iso(-1, 9)),
]
session = dict(access_token='x', refresh_token='y', token_type='bearer', expires_in=3600,
               expires_at=int(now.timestamp()) + 86400,
               user=dict(id=uid, email='owner@example.com', aud='authenticated', role='authenticated'))

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    ctx = b.new_context(viewport={'width': 393, 'height': 852}, device_scale_factor=2,
                        timezone_id='America/Los_Angeles', color_scheme='light')
    ctx.add_init_script(f"localStorage.setItem('sb-demo-auth-token', {json.dumps(json.dumps(session))})")
    def rest(r):
        u = r.request.url
        rows = (([] if 'recommendation' in u else completions if 'task_completions' in u else places if '/places' in u else event_exceptions if 'event_exceptions' in u
                    else event_people if 'event_people' in u else people if '/people' in u
                 else events if '/events' in u else tasks) if r.request.method == 'GET' else [])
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

    # Calendar tab: grid, list, tapping a day, a new event
    page.get_by_role('tab', name=re.compile('Calendar')).click(); page.wait_for_timeout(1200)
    page.screenshot(path=f'{out}/6-calendar.png')
    page.get_by_test_id(f'day-{d(9)}').click(); page.wait_for_timeout(1200)
    page.screenshot(path=f'{out}/6b-calendar-tapped.png')
    page.mouse.move(200, 700); page.mouse.wheel(0, -2000); page.wait_for_timeout(1000)
    page.screenshot(path=f'{out}/6c-calendar-scrolled-up.png')
    page.get_by_label('Add event').click(); page.wait_for_timeout(900)
    page.screenshot(path=f'{out}/7-new-event.png')
    page.go_back(); page.wait_for_timeout(600)
    page.get_by_text('Personal training').first.click(); page.wait_for_timeout(900)
    page.screenshot(path=f'{out}/7b-edit-event.png')
    page.go_back(); page.wait_for_timeout(600)
    page.get_by_text('Hamilton').first.click(); page.wait_for_timeout(900)
    page.screenshot(path=f'{out}/7c-event-with-people.png')
    page.get_by_label('Place: Orpheum. Tap to change').click(); page.wait_for_timeout(900)
    page.screenshot(path=f'{out}/7d-where.png')
    page.get_by_text('Cancel').last.click(); page.wait_for_timeout(600)
    page.get_by_label('Every event at Orpheum').click(); page.wait_for_timeout(1000)
    page.screenshot(path=f'{out}/7e-place.png')
    page.set_viewport_size({'width': 393, 'height': 852})
    print('errors:', errors[:5])
    b.close()
srv.shutdown()
