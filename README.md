# Flow

A calm, all-in-one life tracker built with mental health in mind. It starts as a to-do app and will
grow into calendar, goals, fitness, food, relationships, memories and, eventually, healthy ways to
connect with the people you care about. See [docs/VISION.md](docs/VISION.md).

**Stack:** Expo (React Native + TypeScript, Expo Router) · Supabase (Postgres + Auth) · EAS (cloud
builds, TestFlight, over-the-air updates).

## What works today (v0.1)

- Email/password account (your data is private to you, enforced in the database)
- Home screen grouped into **Overdue · Today · Upcoming · Someday**, plus recently completed
- Quick-add bar with **Today / Tomorrow / Next week / Someday** chips (defaults to Today)
- Tap a task to edit its title and notes, pick any date on a calendar, complete it, or delete it
- Pull to refresh, auto-sync when you reopen the app, light and dark mode, haptics

## Project layout

```
src/
  app/                 Screens (Expo Router: every file is a route)
    _layout.tsx        Root navigator + auth gate
    index.tsx          Home: task list + quick add
    task/[id].tsx      Task detail (modal)
    settings.tsx       Account + sign out
    sign-in.tsx        Sign in / create account
  components/          TaskRow, QuickAdd, DueDatePicker
  providers/           AuthProvider (session), TasksProvider (data + sync)
  lib/                 supabase client, types, date helpers
  theme.ts             Colors, spacing
supabase/migrations/   Database schema (SQL)
```

---

## One-time setup: getting Flow onto your iPhone

You do these steps once; after that, most changes reach your phone without reinstalling.

### 1. Supabase (the database) — ~10 min

1. Create a free account at <https://supabase.com> and click **New project**. Name it `flow`,
   choose a strong database password (save it in your password manager; the app never needs it),
   and pick the West US region.
2. Open **SQL Editor → New query**, paste all of
   [`supabase/migrations/0001_tasks.sql`](supabase/migrations/0001_tasks.sql), and click **Run**.
   Then do the same with every later file in `supabase/migrations/`, in number order.
3. Go to **Authentication → Sign In / Providers → Email** and turn **Confirm email** off for now
   (it's just you; this avoids a confirmation-link round trip). Turn it back on before inviting others.
4. Copy two values from **Project Settings**: the **Project URL** (Data API) and the
   **Publishable key** (API Keys). Don't use the secret / `service_role` key.

### 2. Run it locally (optional but handy) — ~5 min

Requires Node 20+.

```sh
git clone https://github.com/mcoceanflow/flow-personal && cd flow-personal
npm install
cp .env.example .env      # paste your Supabase URL + publishable key into .env
npx expo start --web      # opens in your browser; create your account here
```

### 3. Apple + Expo accounts

1. Enroll in the **Apple Developer Program** ($99/yr) at <https://developer.apple.com/programs/>.
   Approval can take from minutes to a couple of days.
2. Create a free Expo account at <https://expo.dev/signup>.
3. Install **TestFlight** from the App Store on your iPhone.

### 4. Link the project to Expo and store your Supabase keys — ~5 min

```sh
npm install --global eas-cli
eas login
eas init                    # links this repo to an Expo project (adds projectId to app.json)
eas update:configure        # turns on over-the-air updates (adds updates.url to app.json)

# Give cloud builds and updates your Supabase settings (reads your .env):
eas env:push --path .env --environment production --environment preview --environment development --force
```

Commit and push the `app.json` changes that `eas init` / `eas update:configure` make.

### 5. Build and send to TestFlight — ~20–30 min, mostly waiting

```sh
eas build --platform ios --profile production --auto-submit
```

EAS will ask you to sign in with your Apple ID and offer to create the certificates and the App Store
Connect app record for you; say yes. When Apple finishes processing (you'll get an email), open
[App Store Connect](https://appstoreconnect.apple.com) → your app → **TestFlight** → add yourself to an
**Internal Testing** group, then install Flow from the TestFlight app.

---

## Day-to-day: shipping changes to your phone

Automatic (GitHub Actions, needs the one-time `EXPO_TOKEN` secret below):

- **Every push to `main`** runs typecheck + lint and, if they pass, publishes an over-the-air update
  ([publish-update.yml](.github/workflows/publish-update.yml)). Force-close and reopen Flow (sometimes
  twice) to get it. Bigger features are built on a branch and merged when ready.
- **Undo:** revert the commit (`git revert <sha>`) and push; the previous version republishes.
- **Native changes** (new native library, app icon, permissions, Expo SDK upgrade, or bumping
  `version` in app.json) need a new build: GitHub → Actions → **Build iOS for TestFlight** → Run
  workflow ([build-ios.yml](.github/workflows/build-ios.yml)).

One-time setup: create a token at expo.dev → Account settings → Access tokens, then add it on GitHub
under repo Settings → Secrets and variables → Actions as `EXPO_TOKEN`.

Manual equivalents from your computer:
```sh
eas update --channel production --environment production --message "what changed"
eas build --platform ios --profile production --auto-submit
```

## Development commands

```sh
npx expo start       # dev server
npm run typecheck    # TypeScript
npm run lint         # ESLint
```
