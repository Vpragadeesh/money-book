# MoneyBook

Local-first, offline mobile expense ledger with a Neo-Brutalist UI.
Plans: `phase_1_*.md` … `phase_7_*.md` in this repo root. **Phase 1 (foundation) is implemented; later phases are not yet.**

## Stack choice (Phase 1 decision)

React Native / Expo + TypeScript — chosen because this machine has Node + Android SDK but no Flutter/Dart toolchain. If Flutter is preferred later, the Phase 1 spec explicitly allows it; the schema/design tokens here are framework-agnostic and portable.

- App ID: `com.moneybook.moneybook` (Android package + iOS bundle ID; spec placeholder was `com.<handle>.moneybook`)
- SQLite: `expo-sqlite`, WAL mode, `PRAGMA user_version` migration runner
- Fonts bundled locally in `assets/fonts/` (Space Grotesk 500/700, JetBrains Mono 500/700/800, SIL OFL — via Google Fonts)

## Run

```bash
npm install
npm start          # Expo dev server (scan QR with Expo Go, or press a / i / w)
npm run android    # android emulator/device via Expo
npm run ios        # macOS required for iOS builds
```

The launch screen is the **Component Kitchen Sink** (Kit tab): verifies borders, hard shadows, press+haptics, both themes, fonts, and live SQLite status (schema version, init ms, seeded counts). Accounts/Ledger tabs are Phase 2/3 placeholders.

## Verify

```bash
npm test           # money, design-token, and real-SQLite schema/migration/seed tests
npm run typecheck  # tsc --noEmit
npm run lint       # eslint (eslint-config-expo)
npm run format     # prettier --write .
```

Note: DB tests run the actual DDL against Node's built-in `node:sqlite` in-memory.

**On-device verification (real Android 16 device, dev build):** app launches to the Kitchen Sink; SQLite migrates + seeds (6 groups, 12 categories) in **99ms warm** (518ms on very first install in a debug build), inside the <150ms budget warm. Light + OLED-dark themes, hard shadows, press states, bottom sheet, toast, inputs, and safe-area bottom nav were exercised on device. iOS is unverified (needs macOS/Xcode).

For a connected phone over USB, keep Metro reachable:

```bash
adb reverse tcp:8081 tcp:8081
npx expo start --dev-client
```

Without Metro running, the dev build shows Expo's "Unable to load script" red-box — that is the missing dev server, not an app crash.

## Phase 1 layout

```
src/theme/tokens.ts          palette/geometry/fonts (exact spec hex values)
src/theme/ThemeContext.tsx   light/OLED-dark provider + toggle
src/lib/money.ts             integer-cents parse/format (no floats)
src/db/schema.ts             v1 DDL: 9 tables + indexes, integer-cents CHECKs
src/db/migrations.ts         transactional migration runner (user_version)
src/db/seed.ts               idempotent default groups + categories
src/db/client.ts             expo-sqlite open + migrate + seed
src/components/Brutal*       BrutalCard/Button/Input/BottomSheet/Badge/BottomNav/Toast
src/components/MoneyText.tsx JetBrains Mono + tabular figures for amounts
src/screens/KitchenSinkScreen.tsx
App.tsx                      shell: SafeArea, StatusBar, fonts, DB init, bottom nav
```

Hard-shadow technique: shadow is a real ink view translated (4,4) with zero blur (native elevation blurs). On press-in the foreground shifts (3,3) and fires `Haptics.impactAsync(Light)` (`src/components/BrutalSurface.tsx`).

## Not in Phase 1 (per plan)

Ledger engine (Phase 2), transaction composer/calculator (Phase 3), analytics (4), budgets/tags/search (5), credit-card cycles/recurrence/multi-currency (6), security/export/widgets/store (7). Default scaffold icons in `assets/` are Expo placeholders — replace before launch (Phase 7).
