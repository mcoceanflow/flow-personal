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
places = [
    dict(id='pl1', user_id=uid, name='Gym', address=None, latitude=None, longitude=None, maps_id=None,
         created_at=iso(-3, 9), updated_at=iso(-3, 9)),
    dict(id='pl2', user_id=uid, name='Orpheum', address=None, latitude=None, longitude=None, maps_id=None,
         created_at=iso(-3, 9), updated_at=iso(-3, 9)),
]
place_ids = {p['name']: p['id'] for p in places}
def event(i, title, start, t=None, end=None, location=None, recurrence=None, last=None):
    return dict(id=f'e{i}', user_id=uid, title=title, notes=None, location=location, place_id=place_ids.get(location), start_date=start, end_date=last,
                start_time=t, end_time=end, recurrence=recurrence, ended_on=None,
                created_at=iso(-3, 9), updated_at=iso(-3, 9))
weekly = {'kind': 'weekly', 'every': 1}
events = [
    event(1, 'Personal training', d(0), '18:00:00', '19:00:00', 'Gym', weekly),
    event(2, 'Hamilton', d(9), '19:30:00', None, 'Orpheum'),
    event(3, 'Guitar lesson', d(-6), '17:00:00', '18:00:00', None, weekly),
    event(4, 'Wedding in Maui', d(300)),
    event(5, 'Wicked', d(-400), '19:30:00', None, 'Orpheum'),
    event(6, 'Camping at Big Sur', d(3), last=d(5)),
]
def exception(i, ev, original, **kw):
    row = dict(id=f'x{i}', user_id=uid, event_id=ev['id'], original_date=original, cancelled=False, date=None,
               start_time=None, end_time=None, title=None, location=None, notes=None,
               created_at=iso(-1, 9), updated_at=iso(-1, 9))
    row.update(kw)
    return row
people = [
    dict(id='pp1', user_id=uid, name='Sam Lee', contact_id=None, created_at=iso(-2, 9), updated_at=iso(-2, 9)),
    dict(id='pp2', user_id=uid, name='Alex Kim', contact_id=None, created_at=iso(-2, 9), updated_at=iso(-2, 9)),
]
event_people = [
    dict(event_id='e2', person_id='pp1', user_id=uid, created_at=iso(-2, 9)),
    dict(event_id='e2', person_id='pp2', user_id=uid, created_at=iso(-2, 10)),
    dict(event_id='e5', person_id='pp1', user_id=uid, created_at=iso(-2, 11)),
]
event_exceptions = [
    exception(1, events[0], d(7), date=d(8), start_time='18:00:00', end_time='19:00:00', title='Personal training', location='Gym', place_id='pl1'),
    exception(2, events[2], d(1), cancelled=True),
]
def rec(i, title, kind='tv', finished=None):
    return dict(id=f'r{i}', user_id=uid, kind=kind, title=title, notes=None, finished_on=finished,
                created_at=iso(-30, 9), updated_at=iso(-30, 9))
recommendations = [rec(1, 'The Bear'), rec(2, 'Severance'), rec(3, 'Dune', 'book'), rec(4, 'The Pitt', finished=d(-2))]
def mention(i, r, person, day):
    return dict(id=f'm{i}', recommendation_id=r, person_id=person, user_id=uid, recommended_on=day, created_at=iso(-1, 9))
recommendation_mentions = [
    mention(1, 'r1', 'pp1', d(-40)), mention(2, 'r1', 'pp1', d(-3)), mention(3, 'r1', 'pp2', d(-10)),
    mention(4, 'r2', 'pp2', d(-1)), mention(5, 'r3', 'pp1', d(-60)), mention(6, 'r3', 'pp2', d(-60)),
    mention(7, 'r4', 'pp1', d(-20)),
]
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
    # Stand in for the iPhone's Apple Maps search with made-up places.
    ctx.add_init_script('''window.__flowFakeMapsSearch = { searchAsync: async (q) => {
      const s = q.toLowerCase();
      if (s.includes('fox')) return [
        { name: 'Fox Theater', address: '1807 Telegraph Ave, Oakland, CA', latitude: 37.8076, longitude: -122.2697, mapsId: 'I-fox' },
        { name: 'Fox Bakery', address: '9 Elm St, Oakland, CA', latitude: 37.81, longitude: -122.26, mapsId: 'I-bakery' }];
      if (s.includes('orpheum')) return [
        { name: 'Orpheum Theatre', address: '1192 Market St, San Francisco, CA', latitude: 37.7793, longitude: -122.4149, mapsId: 'I-orph' }];
      return [];
    } };''')
    new_ids = {'place': 0, 'event': 0}
    writes = []
    def rest(r):
        url = r.request.url
        if r.request.method == 'GET':
            rows = (recommendation_mentions if 'recommendation_mentions' in url else recommendations if '/recommendations' in url
                    else completions if 'task_completions' in url else places if '/places' in url
                    else event_exceptions if 'event_exceptions' in url
                    else event_people if 'event_people' in url else people if '/people' in url
                    else events if '/events' in url else tasks)
            return r.fulfill(status=200, json=rows, headers={'access-control-allow-origin': '*'})
        writes.append((r.request.method, url, r.request.post_data))
        if r.request.method == 'POST' and '/people' in url and 'event_people' not in url:  # insert(...).select()
            rows = json.loads(r.request.post_data or '[]')
            rows = [dict(id=f'new{i}', user_id=uid, created_at=iso(0, 9), updated_at=iso(0, 9), **row) for i, row in enumerate(rows)]
            return r.fulfill(status=201, json=rows, headers={'access-control-allow-origin': '*'})
        if r.request.method == 'POST' and '/recommendations' in url:  # insert(...).select().single()
            row = rec(99, 'new'); row.update(json.loads(r.request.post_data or '{}'))
            return r.fulfill(status=201, json=row, headers={'access-control-allow-origin': '*'})
        if r.request.method == 'POST' and 'recommendation_mentions' in url:  # insert([...]).select()
            rows = json.loads(r.request.post_data or '[]')
            rows = [dict(id=f'newm{len(writes)}-{i}', user_id=uid, created_at=iso(0, 9), **row) for i, row in enumerate(rows)]
            return r.fulfill(status=201, json=rows, headers={'access-control-allow-origin': '*'})
        if r.request.method == 'POST' and '/places' in url:  # insert(...).select().single()
            new_ids['place'] += 1
            row = dict(id='newplace' if new_ids['place'] == 1 else f"newplace{new_ids['place']}", user_id=uid, address=None, latitude=None, longitude=None, maps_id=None,
                       created_at=iso(0, 9), updated_at=iso(0, 9))
            row.update(json.loads(r.request.post_data or '{}'))
            return r.fulfill(status=201, json=row, headers={'access-control-allow-origin': '*'})
        if r.request.method == 'POST' and '/events' in url:  # insert(...).select().single()
            new_ids['event'] += 1
            row = event(98 + new_ids['event'], 'new', d(0)); row.update(json.loads(r.request.post_data or '{}'))
            return r.fulfill(status=201, json=row, headers={'access-control-allow-origin': '*'})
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
    flow_color = page.get_by_text('Flow', exact=True).first.evaluate('e => getComputedStyle(e).color')
    check('the Flow title turns the accent color', flow_color in ('rgb(47, 125, 109)', 'rgb(91, 181, 162)'), flow_color)
    check('Flow mode hides Done and Someday', not has('Morning walk') and not has('Plan weekend trip'))
    snap('3-flow')
    page.get_by_label(re.compile('Tap to show everything')).click(); page.wait_for_timeout(400)

    # Day outlook: hold the date to see the day's events above the to-dos, tap the date to hide them
    outlook = lambda: page.get_by_test_id('day-outlook')
    check('no events on the Tasks tab until asked', outlook().count() == 0)
    box = page.get_by_label(re.compile('hold to see events')).bounding_box()
    page.mouse.move(box['x'] + 20, box['y'] + 15); page.mouse.down(); page.wait_for_timeout(900); page.mouse.up()
    page.wait_for_timeout(500)
    check("holding the date shows today's events", outlook().count() == 1
          and outlook().get_by_text('Personal training').count() == 1
          and outlook().get_by_text('6:00 – 7:00 PM').count() == 1)
    check('holding the date does not switch to Flow mode', not has('Just what’s left today') and has('Grocery run'))
    snap('3b-outlook')
    for _ in range(4):
        page.get_by_label('Next day').click(); page.wait_for_timeout(250)
    check('the outlook follows the day shown (trip day 2 of 3)', outlook().count() == 1
          and outlook().get_by_text('Camping at Big Sur').count() == 1 and outlook().get_by_text('Day 2 of 3').count() == 1)
    page.get_by_label('Previous day').click(); page.wait_for_timeout(250)
    page.get_by_label('Previous day').click(); page.wait_for_timeout(250)
    check('a day without events says so', outlook().get_by_text('No events this day').count() == 1)
    page.get_by_label('Back to today').click(); page.wait_for_timeout(400)
    page.get_by_label(re.compile('Tap to hide events')).click(); page.wait_for_timeout(400)
    check('tapping the date hides the events, without Flow mode', outlook().count() == 0 and not has('Just what’s left today'))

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

    # Calendar tab: month grid with dots, list below that the grid follows
    page.get_by_role('tab', name=re.compile('Calendar')).click(); page.wait_for_timeout(1200)
    snap('7-calendar')
    day = lambda n: page.get_by_test_id(f'day-{d(n)}')
    day_attr = lambda iso: page.get_by_test_id(f'day-{iso}').get_attribute('aria-selected')
    check('calendar shows this month with today selected', day(0).count() == 1 and day(0).get_attribute('aria-selected') == 'true')
    check('days with events get a dot', 'has events' in (day(0).get_attribute('aria-label') or '')
          and 'has events' not in (day(2).get_attribute('aria-label') or '') if day(2).count() else True)
    check('list shows repeating and one-off events with time and location',
          has('Personal training', exact=False) and has('Gym', exact=False) and has('6:00 – 7:00 PM'.replace(' – ', '\n')))
    check('a moved week shows on its new day', has(re.compile('^Gym · Moved from')))
    check('an event over several days is listed on each day, saying which day it is',
          has('Day 1 of 3') and has('Day 2 of 3') and has('Day 3 of 3'))
    if day(4).count():
        check('each day of it shows busy on the month, joined by a band',
              'busy all day' in (day(4).get_attribute('aria-label') or '')
              and page.get_by_test_id(f'band-{d(4)}').count() == 1 and page.get_by_test_id(f'band-{d(2)}').count() == 0)
    if day(9).count():
        day(9).click(); page.wait_for_timeout(1200)
        check('tapping a day selects it and scrolls the list to it',
              day(9).get_attribute('aria-selected') == 'true' and page.get_by_text('Hamilton').is_visible())
        snap('8-calendar-tapped')
    first_cell = page.locator('[data-testid^="day-"]').first.get_attribute('data-testid')[4:]
    check('weeks start on Sunday', datetime.date.fromisoformat(first_cell).weekday() == 6, first_cell)
    check('the normal list stops about six months out', not has('Wedding in Maui'))
    page.get_by_test_id('month-title').click(); page.wait_for_timeout(900)
    snap('8b-calendar-flow')
    check('Flow mode lists every one-off event, however far ahead', has('Wedding in Maui') and has('That’s every one-off event.'))
    check('tapping the month hides repeating events and keeps one-offs',
          not has('Personal training', exact=False) and not has('Guitar lesson', exact=False) and has('Hamilton'))
    if day(9).count():  # late in the month, nine days ahead isn't on this month's grid
        check('the selected day stays selected in Flow mode', day(9).get_attribute('aria-selected') == 'true')
    check('tapping the month again shows everything',
          (page.get_by_test_id('month-title').click(), page.wait_for_timeout(900), has('Personal training', exact=False))[-1])
    # Hold the month name to jump to a date years back
    box = page.get_by_test_id('month-title').bounding_box()
    page.mouse.move(box['x'] + 20, box['y'] + 10); page.mouse.down(); page.wait_for_timeout(900); page.mouse.up()
    page.wait_for_timeout(600)
    check('holding the month name opens Go to date', has('Go to date'))
    page.get_by_label('Date', exact=True).fill('2023-03-15')
    page.get_by_label('Go', exact=True).click(); page.wait_for_timeout(1200)
    check('Go jumps the calendar to that date', has('March 2023') and day_attr('2023-03-15') == 'true')
    snap('8c-calendar-jumped')
    page.get_by_label('Back to today').locator('visible=true').first.click(); page.wait_for_timeout(1000)
    # Drag the month grid up for next month, down for the previous one
    def drag_grid(dy):
        box = day(0).bounding_box()
        x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        page.mouse.move(x, y); page.mouse.down()
        for i in range(1, 11): page.mouse.move(x, y + dy * i / 10); page.wait_for_timeout(16)
        page.mouse.up(); page.wait_for_timeout(900)
    this_month = datetime.date.fromisoformat(d(0)).strftime('%B')
    next_month = (datetime.date.fromisoformat(d(0)).replace(day=28) + datetime.timedelta(days=7)).strftime('%B')
    drag_grid(-120)
    check('dragging the month up shows the next month', page.get_by_test_id('month-title').inner_text().startswith(next_month),
          page.get_by_test_id('month-title').inner_text())
    snap('8d-calendar-dragged')
    g = page.locator('[data-testid^="day-"]').nth(10).bounding_box()
    page.mouse.move(g['x'] + 10, g['y'] + 10); page.mouse.down()
    for i in range(1, 11): page.mouse.move(g['x'] + 10, g['y'] + 10 + 12 * i); page.wait_for_timeout(16)
    page.mouse.up(); page.wait_for_timeout(900)
    check('dragging it down goes back', page.get_by_test_id('month-title').inner_text().startswith(this_month),
          page.get_by_test_id('month-title').inner_text())
    day(0).click(); page.wait_for_timeout(600)
    check('a tap on a day still selects it', day(0).get_attribute('aria-selected') == 'true')
    page.get_by_label('Add event').click(); page.wait_for_timeout(900)
    check('+ opens a new event with title, place, all day and repeat',
          page.get_by_placeholder('Title').count() == 1 and page.get_by_label('Add a place').count() == 1
          and has('+ Add time') and has('+ Add end date') and has('Every 2 weeks') and not has('Days a week'))
    check('a new event is just a date until you add a time or an end date',
          page.get_by_label('Date', exact=True).count() == 1 and page.get_by_label('Start time').count() == 0
          and page.get_by_label('End date').count() == 0)
    snap('9-new-event')
    writes.clear()
    page.get_by_placeholder('Title').fill('Dinner with Sam')
    page.get_by_label('Add a place').click(); page.wait_for_timeout(900)
    check('Where? lists recent places', has('Where?') and has('Recent places') and has('Orpheum') and has('Gym'))
    page.get_by_label('Search places').fill('orpheum'); page.wait_for_timeout(300)
    check('typing a place you have offers it, not a new one', has('Orpheum') and not has('Add “orpheum”'))
    page.get_by_label('Search places').fill('Nopa'); page.wait_for_timeout(300)
    snap('9d-where')
    page.get_by_text('Add “Nopa”').click(); page.wait_for_timeout(600)
    check('the picked place shows on the event', page.get_by_label('Place: Nopa. Tap to change').count() == 1)
    page.get_by_label('Add', exact=True).click(); page.wait_for_timeout(1200)
    check('adding an event with a new place adds the place, then the event there',
          any(m == 'POST' and '/places' in u and 'Nopa' in (b or '') for m, u, b in writes)
          and any(m == 'POST' and '/events' in u and 'newplace' in (b or '') and 'Nopa' in (b or '') for m, u, b in writes), str(writes))
    check('the new event shows in the list', has('Dinner with Sam'))
    # Picking a place from Apple Maps
    page.get_by_label('Add event').click(); page.wait_for_timeout(900)
    writes.clear()
    page.get_by_placeholder('Title').fill('Concert')
    page.get_by_label('Add a place').click(); page.wait_for_timeout(700)
    page.get_by_label('Search places').fill('fox'); page.wait_for_timeout(1000)
    snap('9g-where-maps')
    check('Where? also searches Apple Maps, with addresses',
          has('On Apple Maps') and has('Fox Theater') and has('1807 Telegraph Ave, Oakland, CA') and has('Add “fox”'))
    page.get_by_label('Search places').fill('zzzz'); page.wait_for_timeout(1000)
    check('Apple Maps finding nothing says so', has('Nothing found on Apple Maps for “zzzz”.'))
    page.get_by_label('Search places').fill('fox t'); page.wait_for_timeout(1000)
    page.get_by_label('Fox Theater', exact=True).click(); page.wait_for_timeout(600)
    check('the Maps place shows on the event', page.get_by_label('Place: Fox Theater. Tap to change').count() == 1)
    page.get_by_label('Add', exact=True).click(); page.wait_for_timeout(1200)
    check('a place picked from Apple Maps is saved with where it is',
          any(m == 'POST' and '/places' in u and '37.8076' in (b or '') and 'I-fox' in (b or '')
              and '1807 Telegraph' in (b or '') for m, u, b in writes), str(writes))
    # An event over several days
    page.get_by_label('Add event').click(); page.wait_for_timeout(900)
    writes.clear()
    page.get_by_placeholder('Title').fill('Mexico')
    check('a one-day event outside any trip gets no trip note', page.get_by_test_id('during-trip').count() == 0)
    page.get_by_text('+ Add end date').click(); page.wait_for_timeout(300)
    check('Add end date adds an end date (next day) without a time',
          page.get_by_label('End date', exact=True).input_value() == d(1) and page.get_by_label('Start time').count() == 0)
    page.get_by_label('End date', exact=True).fill(d(8)); page.wait_for_timeout(300)
    trip_note = page.get_by_test_id('during-trip')
    check('an event that runs into a trip says so', trip_note.count() == 1
          and trip_note.inner_text().startswith('During Camping at Big Sur, '), trip_note.inner_text() if trip_note.count() else '')
    check('picking a later end date makes it a several-day event', has(re.compile(r'^9 days\. Shows on every day')))
    page.get_by_text('Every day', exact=True).click(); page.wait_for_timeout(300)
    check('a several-day event can’t repeat so often it runs into the next one',
          has(re.compile('can’t repeat every day')) and page.get_by_label('Add', exact=True).get_attribute('aria-disabled') == 'true')
    page.get_by_text('Never', exact=True).click(); page.wait_for_timeout(300)
    snap('9h-several-days')
    page.get_by_text('+ Add time').click(); page.wait_for_timeout(300)
    check('Add time adds start and end times to both days', page.get_by_label('Start time').count() == 1
          and page.get_by_label('End time').count() == 1 and has('Remove time'))
    snap('9i-several-days-timed')
    page.get_by_text('Remove time').click(); page.wait_for_timeout(300)
    page.get_by_label('Add', exact=True).click(); page.wait_for_timeout(1200)
    check('it is saved with its last day',
          any(m == 'POST' and '/events' in u and 'Mexico' in (b or '') and f'"end_date":"{d(8)}"' in (b or '')
              and '"start_time":null' in (b or '') for m, u, b in writes), str(writes))
    check('the trip shows on its days in the list', has('Day 1 of 9') and has('Day 9 of 9'))
    # People at events
    check('the list shows who was at an event', has('with Sam Lee & Alex Kim'))
    page.get_by_text('Hamilton').first.click(); page.wait_for_timeout(900)
    check('the event screen lists its people', has('Sam Lee, Alex Kim'))
    page.get_by_label(re.compile('^People:')).click(); page.wait_for_timeout(900)
    check('People opens "Who was there?" with Flow people ticked',
          has('Who was there?') and page.get_by_role('checkbox', name='Sam Lee').get_attribute('aria-checked') == 'true')
    page.get_by_label('Search people').fill('Jordan'); page.wait_for_timeout(300)
    page.get_by_text('Add “Jordan”').click(); page.wait_for_timeout(300)
    page.get_by_label('Remove Alex Kim').click(); page.wait_for_timeout(300)
    snap('9c-who-was-there')
    page.get_by_label('Done', exact=True).click(); page.wait_for_timeout(600)
    check('picked people show on the event', has('Sam Lee, Jordan'))
    writes.clear()
    page.get_by_label('Save', exact=True).click(); page.wait_for_timeout(1200)
    check('saving adds the new person and links them',
          any(m == 'POST' and '/people' in u and 'Jordan' in (b or '') for m, u, b in writes)
          and any(m == 'POST' and 'event_people' in u and 'new0' in (b or '') for m, u, b in writes), str(writes))
    check('saving unlinks the removed person',
          any(m == 'DELETE' and 'event_people' in u and 'pp2' in u for m, u, b in writes), str(writes))
    check('the list shows the new people', has('with Sam Lee & Jordan'))
    # Every event at a place
    page.get_by_text('Hamilton').first.click(); page.wait_for_timeout(900)
    check('the event screen shows its place', page.get_by_label('Place: Orpheum. Tap to change').count() == 1)
    page.get_by_label('Every event at Orpheum').click(); page.wait_for_timeout(1000)
    snap('9e-place')
    check('the place page lists past and upcoming events there',
          has('Wicked') and has('Hamilton') and has('Coming up') and has(re.compile('^1 event here since')))
    # (Place rows' labels end in a full date; the calendar underneath, still in the page on web, doesn't.)
    check('the place page leaves out events elsewhere',
          page.get_by_label(re.compile(r'^Wicked, \w+ \d+, \d{4}')).count() == 1
          and page.get_by_label(re.compile(r'^Personal training, \w+ \d+, \d{4}')).count() == 0)
    writes.clear()
    page.get_by_label('Place name').fill('Orpheum Theatre'); page.get_by_label('Place name').blur(); page.wait_for_timeout(900)
    check('renaming a place renames it everywhere',
          any(m == 'PATCH' and '/places' in u and 'Orpheum Theatre' in (b or '') for m, u, b in writes)
          and any(m == 'PATCH' and '/events' in u and 'place_id=eq.pl2' in u for m, u, b in writes), str(writes))
    page.go_back(); page.wait_for_timeout(600)
    # Every event with a person
    snap('9f-event-people-links')
    page.get_by_label('Every event with Sam Lee').click(); page.wait_for_timeout(1000)
    snap('9f-person')
    check('the person page lists events together, past and coming up',
          has(re.compile('^1 event together since')) and has('Coming up')
          and page.get_by_label(re.compile(r'^Wicked, \w+ \d+, \d{4}')).count() == 1
          and page.get_by_label(re.compile(r'^Hamilton, \w+ \d+, \d{4}')).count() == 1)
    check('the person page shows who else was there', has('also with Jordan', exact=False))
    check('the person page leaves out events without them',
          page.get_by_label(re.compile(r'^Personal training, \w+ \d+, \d{4}')).count() == 0)
    writes.clear()
    page.get_by_label("Person's name").fill('Sam Lee-Park'); page.get_by_label("Person's name").blur(); page.wait_for_timeout(900)
    check('renaming a person saves the new name',
          any(m == 'PATCH' and '/people' in u and 'Sam Lee-Park' in (b or '') for m, u, b in writes), str(writes))
    page.go_back(); page.wait_for_timeout(600)
    page.go_back(); page.wait_for_timeout(800)
    # The day picked on the Calendar carries over to Tasks
    if day(9).count():
        day(9).click(); page.wait_for_timeout(900)
        page.get_by_role('tab', name=re.compile('Tasks')).click(); page.wait_for_timeout(900)
        want = datetime.date.fromisoformat(d(9)).strftime('%b %-d')
        check('switching to Tasks shows the day picked on the Calendar', has(re.compile(want)), want)
        snap('9b-tasks-from-calendar')
        page.get_by_label('Back to today').locator('visible=true').first.click(); page.wait_for_timeout(600)
        page.get_by_role('tab', name=re.compile('Calendar')).click(); page.wait_for_timeout(600)
        page.get_by_role('tab', name=re.compile('Tasks')).click(); page.wait_for_timeout(600)
        check('arrows/Today on Tasks are not undone by switching tabs again', has('Today'))
    else:
        page.get_by_role('tab', name=re.compile('Tasks')).click(); page.wait_for_timeout(600)

    # People & Places tab
    page.get_by_role('tab', name=re.compile('People')).click(); page.wait_for_timeout(900)
    snap('10-people')
    names = [l.split(',')[0] for l in page.locator('[aria-label$="last"], [role=button][aria-label]').evaluate_all(
        "els => els.map(e => e.getAttribute('aria-label'))") if re.search(r', (\d+ events?|Next|No events)', l)]
    check('People lists everyone, most recent first, then coming up, then the rest',
          names[:3] == ['Sam Lee-Park', 'Jordan', 'Alex Kim'], str(names))
    check('a person shows how many times and when last', has(re.compile(r'^1 event · last ')))
    check('someone with only a future event shows when next', has(re.compile(r'^Next ')))
    page.get_by_label('Search people').fill('jord'); page.wait_for_timeout(300)
    check('searching people filters the list',
          page.get_by_label(re.compile(r'^Jordan, ')).count() == 1 and page.get_by_label(re.compile(r'^Alex Kim, ')).count() == 0)
    page.get_by_label(re.compile(r'^Jordan, ')).click(); page.wait_for_timeout(900)
    check('tapping a person opens their page', page.get_by_label("Person's name").input_value() == 'Jordan')
    page.go_back(); page.wait_for_timeout(700)
    page.get_by_role('tab', name='Places').click(); page.wait_for_timeout(600)
    snap('10b-places')
    check('Places lists places with counts',
          page.get_by_label(re.compile(r'^Orpheum Theatre, 1 event · last ')).count() == 1
          and page.get_by_label(re.compile(r'^Gym, \d+ events? · last ')).count() == 1)
    page.get_by_label('Search places').fill('zzz'); page.wait_for_timeout(300)
    check('a search with no match says so', has('No places match “zzz”.'))
    page.get_by_label('Search places').fill(''); page.wait_for_timeout(300)
    page.get_by_label(re.compile(r'^Orpheum Theatre, ')).click(); page.wait_for_timeout(900)
    check('tapping a place opens its page', page.get_by_label('Place name').input_value() == 'Orpheum Theatre')
    # Matching a place you typed to Apple Maps
    check('a place not on the map offers "Find on Apple Maps"', page.get_by_label('Find on Apple Maps').count() == 1)
    page.get_by_label('Find on Apple Maps').click(); page.wait_for_timeout(1200)
    check('Find on Apple Maps searches for the place by its name',
          page.get_by_label('Search Apple Maps').input_value() == 'Orpheum Theatre' and has('1192 Market St, San Francisco, CA'))
    writes.clear()
    page.get_by_label('Orpheum Theatre', exact=True).click(); page.wait_for_timeout(900)
    check('matching saves where the place is', any(m == 'PATCH' and '/places' in u and 'id=eq.pl2' in u
                                                 and '37.7793' in (b or '') and 'I-orph' in (b or '') for m, u, b in writes), str(writes))
    snap('10c-place-on-map')
    check('a place on the map shows its address, a map and Open in Apple Maps',
          has('1192 Market St, San Francisco, CA') and has('Open in Apple Maps ›') and page.get_by_label('Map with 1 pin').count() == 1)
    check('matching keeps your name for the place', page.get_by_label('Place name').input_value() == 'Orpheum Theatre')
    page.go_back(); page.wait_for_timeout(700)
    page.get_by_label('Show on a map').click(); page.wait_for_timeout(800)
    snap('10d-places-map')
    check('the Places map shows every place on the map',
          page.get_by_label('Map with 2 pins').count() == 1 and has(re.compile(r'^2 of 4 places are on the map')), )
    page.get_by_label('Pin: Fox Theater').click(); page.wait_for_timeout(900)
    check('tapping a pin opens the place', page.get_by_label('Place name').input_value() == 'Fox Theater')
    page.go_back(); page.wait_for_timeout(700)
    page.get_by_label('Show as a list').click(); page.wait_for_timeout(500)
    page.get_by_role('tab', name=re.compile('Tasks')).click(); page.wait_for_timeout(600)

    page.get_by_role('tab', name=re.compile('Calendar')).click(); page.wait_for_timeout(900)
    # Editing a repeating event: this event only, or all future events
    def open_event(ev_id, date):
        # A fresh start each time (so no earlier change carries over), then the app's own navigation.
        page.goto('http://127.0.0.1:8766/'); page.wait_for_timeout(2500)
        page.evaluate(f"window.history.pushState(null, '', '/event/{ev_id}?date={date}'); dispatchEvent(new PopStateEvent('popstate'))")
        page.wait_for_timeout(1200)
    def set_scope(scope):
        page.evaluate(f"window.__flowFakeScope = {json.dumps(scope)}")
    week2 = d(14)
    writes.clear()
    open_event('e1', week2)
    check('a repeating event opens on the week tapped', page.get_by_placeholder('Title').input_value() == 'Personal training')
    page.get_by_placeholder('Title').fill('PT with Jo')
    set_scope(None)
    page.get_by_label('Save', exact=True).click(); page.wait_for_timeout(700)
    check('Cancel in "this or all future?" keeps the screen open and saves nothing',
          page.get_by_placeholder('Title').count() == 1 and not writes, str(writes))
    set_scope('one')
    page.get_by_label('Save', exact=True).click(); page.wait_for_timeout(1000)
    check('"This event only" saves a change for that week alone',
          any(m == 'POST' and 'event_exceptions' in u and 'PT with Jo' in (b or '') and week2 in (b or '') for m, u, b in writes)
          and not any('/events' in u and 'event_exceptions' not in u for m, u, _ in writes), str(writes))
    writes.clear()
    open_event('e1', week2)
    page.get_by_placeholder('Title').fill('PT with Jo')
    set_scope('future')
    page.get_by_label('Save', exact=True).click(); page.wait_for_timeout(1200)
    check('"All future events" from a later week ends the old series there and starts a new one',
          any(m == 'PATCH' and '/events' in u and 'id=eq.e1' in u and week2 in (b or '') and 'ended_on' in (b or '') for m, u, b in writes)
          and any(m == 'POST' and '/events' in u and 'event_exceptions' not in u and 'PT with Jo' in (b or '') and week2 in (b or '')
                  for m, u, b in writes), str(writes))
    writes.clear()
    open_event('e1', d(0))
    set_scope('future')
    page.get_by_placeholder('Title').fill('Training')
    page.get_by_label('Save', exact=True).click(); page.wait_for_timeout(1200)
    check('"All future events" from the first week just changes the series',
          any(m == 'PATCH' and '/events' in u and 'id=eq.e1' in u and 'Training' in (b or '') and 'ended_on' not in (b or '') for m, u, b in writes)
          and not any(m == 'POST' and '/events' in u and 'event_exceptions' not in u for m, u, _ in writes), str(writes))
    writes.clear()
    open_event('e3', d(8))
    set_scope('future')
    page.get_by_text('Delete event').click(); page.wait_for_timeout(1000)
    check('deleting all future events ends the series from that week',
          any(m == 'PATCH' and '/events' in u and 'id=eq.e3' in u and 'ended_on' in (b or '') and d(8) in (b or '') for m, u, b in writes), str(writes))
    page.goto('http://127.0.0.1:8766/'); page.wait_for_timeout(2500)

    page.get_by_role('tab', name=re.compile('Tasks')).click(); page.wait_for_timeout(600)
    # Swipe left to delete (tasks and events)
    def swipe_left(text):
        row = page.get_by_text(re.compile('^' + re.escape(text))).locator('visible=true').first
        row.scroll_into_view_if_needed(); box = row.bounding_box()
        x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        # A finger, not the mouse: on the web the mouse drag reads as a tap.
        cdp = page.context.new_cdp_session(page)
        touch = lambda kind, px: cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': px})
        touch('touchStart', [{'x': x, 'y': y}])
        for i in range(1, 11): touch('touchMove', [{'x': x - 12 * i, 'y': y + 1}]); page.wait_for_timeout(16)
        touch('touchEnd', []); page.wait_for_timeout(500)
        cdp.detach()
    if page.get_by_label('Back to today').locator('visible=true').count():
        page.get_by_label('Back to today').locator('visible=true').first.click(); page.wait_for_timeout(600)
    writes.clear()
    swipe_left('Reply to Sam')
    check('swiping a task left shows its Delete button', page.get_by_label('Delete "Reply to Sam"').locator('visible=true').count() == 1)
    page.get_by_label('Delete "Reply to Sam"').locator('visible=true').first.click(); page.wait_for_timeout(900)
    check('Delete removes the task', not has('Reply to Sam')
          and any(m == 'DELETE' and '/tasks' in u and f'id=eq.{tid(4)}' in u for m, u, _ in writes), str(writes))
    page.get_by_role('tab', name=re.compile('Calendar')).click(); page.wait_for_timeout(900)
    writes.clear()
    swipe_left('Personal training')
    page.get_by_label('Delete "Personal training"').locator('visible=true').first.click(); page.wait_for_timeout(900)
    check('swiping a repeating event deletes just that one (this event only)',
          any(m == 'POST' and 'event_exceptions' in u and '"cancelled":true' in (b or '').replace(' ', '') and d(0) in (b or '')
              for m, u, b in writes)
          and not any('/events' in u and 'event_exceptions' not in u for m, u, _ in writes), str(writes))
    # A fresh start: on the web build, only the first swipe on the Calendar opens a row (the
    # Tasks list doesn't do this; on the iPhone, swipes are checked by hand for now).
    page.goto('http://127.0.0.1:8766/'); page.wait_for_timeout(2500)
    page.get_by_role('tab', name=re.compile('Calendar')).click(); page.wait_for_timeout(900)
    if not day(9).count(): drag_grid(-120)  # late in the month it's on next month's grid
    day(9).click(); page.wait_for_timeout(1000)
    writes.clear()
    swipe_left('Hamilton')
    page.get_by_label('Delete "Hamilton"').locator('visible=true').first.click(); page.wait_for_timeout(900)
    check('swiping a one-off event deletes it', not has('Hamilton')
          and any(m == 'DELETE' and '/events' in u and 'id=eq.e2' in u for m, u, _ in writes), str(writes))
    snap('11-swiped')
    page.get_by_role('tab', name=re.compile('Tasks')).click(); page.wait_for_timeout(600)

    # Settings (its own tab; no longer on the Tasks screen)
    check('Tasks has no Settings button', page.get_by_role('button', name='Settings').count() == 0)
    page.get_by_role('tab', name=re.compile('Settings')).click(); page.wait_for_timeout(800)
    check('Settings has "New day starts at"', has('New day starts at') and has('4 AM'))
    check(f'Settings shows the update version ({APP_VERSION})', has(f'Flow {APP_VERSION}'))
    snap('6-settings')

    # "New day starts at": at 3 AM, a 4 AM start still shows yesterday, and the choice is kept
    # Recommendations: most recommended first, +1 when someone recommends it again, finished
    page.goto('http://127.0.0.1:8766/'); page.wait_for_timeout(2500)
    page.get_by_role('tab', name=re.compile('Recs')).click(); page.wait_for_timeout(800)
    snap('13-recs')
    rows = page.get_by_label(re.compile(r', \d+ recs?, '))
    labels = [rows.nth(i).get_attribute('aria-label') for i in range(rows.count())]
    check('Recs lists what to try, most recommended first',
          [l.split(',')[0] for l in labels] == ['The Bear', 'Dune', 'Severance'], str(labels))
    check('each rec shows who recommended it and how often', has('TV show · Sam Lee ×2 & Alex Kim'))
    page.get_by_role('button', name=re.compile('^Books')).click(); page.wait_for_timeout(400)
    check('a kind chip shows only that kind', has('Dune') and not has('The Bear'))
    page.get_by_role('button', name='All', exact=True).click(); page.wait_for_timeout(300)
    page.get_by_role('tab', name='Finished').click(); page.wait_for_timeout(400)
    check('Finished shows what you finished', has('The Pitt') and not has('The Bear'))
    page.get_by_role('tab', name=re.compile('^To try')).click(); page.wait_for_timeout(400)
    page.get_by_label('Search recommendations').fill('alex'); page.wait_for_timeout(300)
    check('search finds recs by who recommended them', has('The Bear') and has('Dune') and has('Severance'))
    page.get_by_label('Search recommendations').fill(''); page.wait_for_timeout(300)
    page.get_by_text('The Bear').click(); page.wait_for_timeout(900)
    snap('13b-rec')
    check('a rec shows who recommended it and when', has('Recommended 3 times by 2 people') and has('Sam Lee', exact=False)
          and page.get_by_label('Alex Kim recommended it again').count() == 1)
    writes.clear()
    page.get_by_label('Alex Kim recommended it again').click(); page.wait_for_timeout(800)
    check('+ counts another recommendation from that person',
          has('Recommended 4 times by 2 people')
          and any(m == 'POST' and 'recommendation_mentions' in u and 'pp2' in (b or '') for m, u, b in writes), str(writes))
    writes.clear()
    page.get_by_label('One less from Sam Lee').click(); page.wait_for_timeout(800)
    check('− takes one back', has('Recommended 3 times by 2 people')
          and any(m == 'DELETE' and 'recommendation_mentions' in u and 'm2' in u for m, u, b in writes), str(writes))
    writes.clear()
    page.get_by_label('I finished it').click(); page.wait_for_timeout(800)
    snap('13c-rec-finished')
    check('finishing it says who to talk it over with', has('Talk it over with the people who recommended it:')
          and any(m == 'PATCH' and '/recommendations' in u and 'finished_on' in (b or '') for m, u, b in writes), str(writes))
    page.get_by_label('Done', exact=True).click(); page.wait_for_timeout(700)
    check('a finished rec leaves the To try list', not has('The Bear'))
    # Add a new one, with who recommended it
    page.get_by_label('Add a recommendation').click(); page.wait_for_timeout(900)
    page.get_by_role('radio', name='TV show').click()
    page.get_by_label('Title').fill('the pitt'); page.wait_for_timeout(300)
    check('adding one you already have says so', page.get_by_test_id('already-have').count() == 1)
    page.get_by_label('Title').fill('Andor'); page.wait_for_timeout(300)
    check('a new title has no "already have" note', page.get_by_test_id('already-have').count() == 0)
    page.get_by_label('Who recommended it?').click(); page.wait_for_timeout(700)
    check('the people picker asks who recommended it', has('Who recommended it?'))
    page.get_by_role('checkbox', name='Alex Kim').click(); page.get_by_label('Done', exact=True).last.click(); page.wait_for_timeout(500)
    writes.clear()
    snap('13d-new-rec')
    page.get_by_label('Add', exact=True).click(); page.wait_for_timeout(1200)
    check('adding saves it with who recommended it',
          any(m == 'POST' and '/recommendations' in u and 'Andor' in (b or '') for m, u, b in writes)
          and any(m == 'POST' and 'recommendation_mentions' in u and 'pp2' in (b or '') for m, u, b in writes), str(writes))
    check('the new rec is on the list', has('Andor'))
    # A person's page lists what they recommended
    page.goto('http://127.0.0.1:8766/'); page.wait_for_timeout(2500)
    page.get_by_role('tab', name=re.compile('People')).click(); page.wait_for_timeout(700)
    page.get_by_text('Sam Lee', exact=True).click(); page.wait_for_timeout(900)
    snap('13e-person-recs')
    check('the person page lists what they recommended', has('Recommended to you') and has('The Bear') and has('Dune'))

    early = ctx.new_page()
    early.clock.install(time=datetime.datetime.combine(datetime.date.fromisoformat(d(0)), datetime.time(3, 0), tz))
    early.goto('http://127.0.0.1:8766/'); early.wait_for_timeout(2500)
    title = lambda: early.get_by_label(re.compile('Tap for Flow mode')).first.get_attribute('aria-label') or ''
    long_day = lambda n: datetime.date.fromisoformat(d(n)).strftime('%a, %b %-d')
    before = title()
    early.get_by_role('tab', name=re.compile('Settings')).click(); early.wait_for_timeout(700)
    early.get_by_role('radio', name='4 AM').click(); early.wait_for_timeout(300)
    check('picking 4 AM explains it', early.get_by_text('Until 4 AM, Flow keeps showing the previous day', exact=False).count() > 0)
    early.get_by_role('tab', name=re.compile('Tasks')).click(); early.wait_for_timeout(800)
    check('at 3 AM with a 4 AM start, Today is still yesterday', before.startswith(long_day(0) + '.') and title().startswith(long_day(-1) + '.'), f'{before} -> {title()}')
    early.reload(); early.wait_for_timeout(2500)
    check('the start-of-day choice is kept after restarting', title().startswith(long_day(-1) + '.'), title())
    early.get_by_role('tab', name=re.compile('Settings')).click(); early.wait_for_timeout(700)
    early.get_by_role('radio', name='Midnight').click(); early.wait_for_timeout(300)
    early.close()

    # Signed out: the sign-in screen
    out = b.new_context(viewport={'width': 393, 'height': 852}, timezone_id='America/Los_Angeles')
    def token(r):
        body = json.loads(r.request.post_data or '{}')
        if body.get('password') == 'right-password':
            return r.fulfill(status=200, json=session, headers={'access-control-allow-origin': '*'})
        return r.fulfill(status=400, json={'error': 'invalid_grant', 'error_description': 'Invalid login credentials'},
                         headers={'access-control-allow-origin': '*'})
    out.route('**/demo.supabase.co/auth/v1/token**', token)
    out.route('**/demo.supabase.co/rest/v1/**', rest)
    sp = out.new_page()
    sp.on('pageerror', lambda e: errors.append(str(e)))
    sp.goto('http://127.0.0.1:8766/'); sp.wait_for_timeout(2500)
    check('signed out, Flow shows the sign-in screen and no tasks',
          sp.get_by_placeholder('Email').count() == 1 and sp.get_by_placeholder('Password').count() == 1
          and sp.get_by_text('Call the dentist').count() == 0)
    sp.get_by_placeholder('Email').fill('tester@example.com')
    sp.get_by_placeholder('Password').fill('wrong')
    sp.get_by_text('Sign in', exact=True).click(); sp.wait_for_timeout(1200)
    check('a wrong password says so and stays on sign-in',
          sp.get_by_text('Invalid login credentials').count() == 1 and sp.get_by_placeholder('Email').count() == 1)
    sp.get_by_placeholder('Password').fill('right-password')
    sp.get_by_text('Sign in', exact=True).click(); sp.wait_for_timeout(2500)
    check('the right password opens Today', sp.get_by_text('Call the dentist').count() > 0)
    if shots: sp.screenshot(path=f'{shots}/12-signed-in.png')
    out.close()

    check('no errors in the app', not errors, '; '.join(errors[:3]))
    b.close()
srv.shutdown()

print(f'\n{len(failures)} failed' if failures else '\nAll screen checks passed')
sys.exit(1 if failures else 0)
