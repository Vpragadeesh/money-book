# Phase 1: Mobile Foundation, Architecture & Neo-Brutalist UI Kit

## 1. Objective
Establish the **MoneyBook** mobile app foundation (Flutter or React Native / Expo), local-first SQLite database schema, and a reusable Neo-Brutalist mobile UI component kit with tactile press physics and haptic feedback.

---

## 2. Neo-Brutalist Mobile Design System

### 2.1 Color Palette (Light & OLED Dark)
| Token | Light Mode | Dark Mode | Usage |
| :--- | :--- | :--- | :--- |
| `bgCanvas` | `#F4F1EA` (Warm Paper) | `#000000` (True OLED Black) | Screen background |
| `bgSurface` | `#FFFFFF` | `#141414` | Cards, bottom sheets, inputs |
| `inkPrimary` | `#121212` | `#F4F1EA` | Text, borders, hard shadows |
| `accentIncome` | `#C6F135` (Acid Lime) | `#00E599` (Electric Mint) | Income badges & totals |
| `accentExpense` | `#FF5E5B` (Signal Coral) | `#FF4D4D` | Expense badges & alerts |
| `accentTransfer` | `#38DBFF` (Cyan) | `#3B82F6` (Cobalt) | Transfers & info |
| `accentCta` | `#FFD100` (Acid Yellow) | `#FFE600` | Primary buttons, FAB, active tab |
| `accentSecondary` | `#D4A5FF` (Lilac) | `#C084FC` | Tags, bookmarks |

### 2.2 Mobile Geometry, Touch & Haptics
* **Borders:** Uniform `2.5px–3px` solid `#121212` on cards, buttons, and inputs (`2px` on compact pills).
* **Shadows:** Hard offset drop shadows (`4dp x 4dp`, `0` blur) rendered via layered offset containers/BoxDecoration (since native Android elevation blurs).
* **Corner Radius:** Sharp-to-minimal (`0dp–8dp` max).
* **Touch Targets:** Minimum `48dp × 48dp` hit areas on all interactive controls.
* **Tactile Press & Haptics:** On `onPressIn`, shift element `(3dp, 3dp)` to collapse the shadow and trigger a light native haptic impact (`HapticFeedback.lightImpact()`).

### 2.3 Typography
* **Headings & UI:** `Space Grotesk` (Weights: 500, 700) bundled as local font assets.
* **Financial Figures & Codes:** `JetBrains Mono` (Weights: 500, 700, 800) with tabular figures (`fontFeatures: [FontFeature.tabularFigures()]`) enforced on all monetary values.

---

## 3. Local-First Mobile Database (SQLite)
Use native SQLite (`sqflite` / `drift` for Flutter, or `expo-sqlite` / `op-sqlite` for React Native) with WAL mode enabled for crash safety:

1. `account_groups` (`id`, `name`, `type` [`asset` | `liability`], `sort_order`)
2. `accounts` (`id`, `group_id`, `name`, `currency`, `initial_balance_cents`, `current_balance_cents`, `is_hidden`, `credit_limit_cents`, `statement_day`, `payment_day`, `linked_account_id`)
3. `categories` (`id`, `parent_id`, `name`, `type` [`income` | `expense`], `icon`, `color`, `sort_order`)
4. `transactions` (`id`, `type` [`income` | `expense` | `transfer`], `amount_cents`, `fee_cents`, `account_id`, `to_account_id`, `category_id`, `date_iso`, `note`, `memo`, `receipt_path`, `created_at`, `updated_at`)
5. `tags` (`id`, `name`, `color`) & `transaction_tags` (`transaction_id`, `tag_id`)
6. `budgets` (`id`, `category_id`, `month_key`, `limit_cents`)
7. `recurring_rules` (`id`, `template_json`, `frequency`, `next_run_date`, `installments_total`, `installments_done`)
8. `bookmarks` (`id`, `label`, `template_json`, `sort_order`)
9. `settings` (`key`, `value`)

---

## 4. Implementation Tasks
- [x] Initialize mobile project (`com.<handle>.moneybook`), configure linter, formatter, and SafeArea / status-bar styling.
- [x] Bundle `Space Grotesk` and `JetBrains Mono` font assets and configure Light & OLED Dark theme tokens.
- [x] Build core mobile UI primitives: `BrutalCard`, `BrutalButton`, `BrutalInput`, `BrutalBottomSheet`, `BrutalBadge`, `BrutalBottomNav`, `BrutalToast`.
- [x] Set up SQLite database, migration runner, and initial seed data (default groups & categories).
- [x] Build a "Component Kitchen Sink" dev screen to verify borders, hard shadows, haptics, and safe areas on Android & iOS emulators.

---

## 5. Acceptance Criteria
- All UI primitives render crisp `3dp` borders and zero-blur offset shadows on both Android and iOS.
- SQLite initializes offline in under 150ms, persists across app restarts, and stores all amounts as integer cents.
- Bottom navigation and safe-area insets adapt cleanly to notched and gesture-bar devices.