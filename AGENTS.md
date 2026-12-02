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
- Data flows through providers in `src/providers/` and updates optimistically, rolling back on error.
- Distribution: EAS Build → TestFlight on the owner's iPhone. Every push to `main` auto-publishes an
  `eas update` via GitHub Actions after typecheck + lint, and the owner tests on his phone right away,
  so keep `main` working. Put multi-step features on a branch and merge when done. When a change needs
  a new native build, say so clearly (he runs the manual "Build iOS for TestFlight" workflow).
- Network note for cloud agents: `npx expo install` may need `EXPO_OFFLINE=1` when api.expo.dev is
  unreachable (it then uses the SDK's bundled version list).
