This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## About this project (Flow)

Flow is a personal, mental-health-first life tracker. It starts as a to-do app and grows into calendar,
goals, fitness, food, relationships and memories, and later healthy social features. Read
`docs/VISION.md` for principles: calm over engagement, private by default, build from real daily use.

- Backend: Supabase. Schema changes go in a new numbered file in `supabase/migrations/`, and every
  table gets row level security with policies scoped to `auth.uid()`, plus an explicit
  `grant ... to authenticated` (this Supabase project does not auto-grant new tables). Never put a secret or
  service_role key in the client.
- Applying migrations: when the Supabase connector is available (project `flow-personal`, id
  `razmepkfngtchtzbeadr`), apply the new migration file with it yourself, check the result, and tell the
  owner in a line. Ask him first for anything that deletes or rewrites data. Without the connector, he
  pastes the file into the dashboard's SQL Editor (works from his phone).
- After applying a migration that touches policies, test it as the owner before shipping: in one
  `execute_sql` call, `begin;` set `request.jwt.claims` to his user id, `set local role authenticated;`,
  run the inserts/updates/selects the app will make, then `rollback;`. A policy must never query its
  own table (that recursed in 0006); use a `security definer` function such as `public.is_own_task`.
- Data flows through providers in `src/providers/` and updates optimistically, rolling back on error.
- Distribution: EAS Build → TestFlight on the owner's iPhone. Every push to `main` auto-publishes an
  `eas update` via GitHub Actions after typecheck + lint, and the owner tests on his phone right away,
  so keep `main` working. Put multi-step features on a branch and merge when done. When a change needs
  a new native build, say so clearly. Agents can start it themselves (`gh workflow run build-ios.yml`);
  the build runs on EAS (~20-30 min) and auto-submits to TestFlight (ascAppId is in eas.json). If only
  the submit fails, run "Submit iOS build to TestFlight" (`submit-ios.yml`) with the EAS build ID.
- Versions: bump `APP_VERSION` in `src/lib/version.ts` with every change pushed to `main` (patch for
  fixes, minor for a new phase) and tell the owner the new number; he checks it in Settings to confirm
  the update arrived. Never change `version` in `app.json` except alongside a new TestFlight build: the
  update runtime is tied to it, so changing it alone stops updates reaching his phone.
- Network note for cloud agents: `npx expo install` may need `EXPO_OFFLINE=1` when api.expo.dev is
  unreachable (it then uses the SDK's bundled version list).

## Before you start (always)

GitHub (`mcoceanflow/flow-personal`, branch `main`) is the source of truth. Changes get pushed from
several places (cloud sessions, the owner's PC), so any local copy can be behind.

- When working in the owner's local copy (`C:\Users\kevin\Documents\flow-personal`), run `git pull`
  before reading or changing anything. If there are uncommitted local changes, stop and ask before pulling.
- Before pushing from any copy, run `git pull --rebase` so you're building on the latest `main`.

## Working with the owner

The owner is not a software engineer. He has strong product ideas and relies on you for the engineering
judgment. Act like a trusted senior engineer and product partner, not an order-taker.

- **Push back when something seems off.** If a request would add complexity that isn't worth it, cause
  problems later (data model, privacy, security, cost, App Store rules), go against `docs/VISION.md`, or
  there's a simpler way to get the same result, say so plainly before building. Explain the trade-off in
  everyday language and recommend what you'd do. He makes the final call; once he decides, build it well.
- **Ask when it matters.** If a request is ambiguous and a wrong guess would be costly or hard to undo,
  ask a short question first. For small, easily reversed choices, pick a sensible default and mention it.
- **Explain in plain English.** Avoid jargon, or define it in a few words when you need it. Lead with what
  changes for him on his phone, not with implementation details.
- **Flag consequences up front:** anything that needs a new TestFlight build, a database migration, a
  new paid service, or that could lose or expose data.
- **Suggest, don't sprawl.** It's fine to point out a better idea or a future risk in a sentence or two,
  but don't build things he didn't ask for.

## Tests

Three layers, by speed. Every feature or fix gets a test in the fastest layer that can catch it,
in the same change; when fixing a bug, first add a test that fails because of it.

1. **Logic tests** (`npm test`, ~1 s): `tests/unit/*.test.ts` on the pure modules in `src/lib`
   (dates and day rollover, `recurrence`, `dayView`, `reorderMath`, `steps`, positions). Keep rules
   in `src/lib` (not in components) so they can be tested. Run before every push; `publish-update.yml`
   refuses to publish to the owner's phone if they fail.
2. **Screen checks** (`e2e/web/checks.py`, ~1 min after a web build): click through the web build
   with mocked data and assert behaviour (day view, arrows, Flow mode, steps, drag saves order,
   task screen, Settings, version). Run for any UI change; add a check for new screens/behaviour.
   **Database checks** (`e2e/db-rules.mjs`, needs the test account): access rules as
   `tester@example.com`. Add a check for every migration that touches tables or policies.
   Both run on every push in `checks.yml` (with typecheck, lint and logic tests); see results with
   `gh run list --workflow checks.yml` and `gh run view <id> --log`.
3. **iPhone gesture tests** (`ios-sim-test.yml`, ~40 min): run automatically on pushes that touch
   drag/swipe/sheet code, native deps or app config (see its `paths`), or by hand with
   `gh workflow run ios-sim-test.yml --ref <branch>`. Add a test in `e2e/ios/Tests` for new gestures.
   Don't wait on it for unrelated changes. Each test gets one automatic retry (a slow GitHub Mac
   can time out launching the app); `SUMMARY.txt` lists any test that needed it. A test that keeps
   needing the retry is flaky or hiding a real bug: look into it rather than relying on the retry.
   Before a gesture, wait for the list to stop moving (`waitUntilStill`), and aim at points measured
   from the list itself, not from the screen size (simulator models differ).

Tell the owner in a line which layers ran and passed.

## Seeing the app (cloud agents)

Two ways, both with fake data only (the repo is public, and stays public by the owner's choice):

- **Web preview (fast, layout):** `scripts/preview.py` opens the web build at iPhone size with
  mocked tasks and saves screenshots (see its header for the two commands). Use it for any UI change.
- **iPhone simulator (slow, ~35-40 min, real iOS touch handling):** `gh workflow run ios-sim-test.yml
  --ref <branch>` builds Flow for the simulator on GitHub's free Mac runner, resets the test account
  (`tester@example.com`, fake tasks from `e2e/seed.mjs`), and runs the XCUITest gestures in
  `e2e/ios/Tests` (press-hold-drag on the day list, steps, the task sheet, edge auto-scroll). Results
  are force-pushed to the `e2e-results` branch (`SUMMARY.txt`, `test-log.txt`, `shots/*.png`): read
  them with `git fetch origin e2e-results && git archive FETCH_HEAD | tar -x -C <dir>` (artifact
  downloads are blocked from cloud sessions). Use it for anything involving gestures, sheets or
  native behaviour; the web preview can't reproduce those. Rows are matched by text inside their
  combined accessibility label (e.g. `Complete "Alpha", Alpha`). The screen recording is unreliable;
  rely on the screenshots.

The owner still tests feel and gestures on his phone.
