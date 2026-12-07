# Phase 7: Security, Portability, Widgets & Store Launch

## 1. Objective
Harden **MoneyBook** for daily real-world mobile use with biometric security, full data portability (Excel/CSV/JSON), LAN PC Edit, native home-screen widgets, and Google Play / App Store release.

---

## 2. Mobile Security & Privacy
* **App Lock:** 4-to-6 digit Neo-Brutalist PIN pad + native Biometric Authentication (Android BiometricPrompt / iOS Face ID & Touch ID).
* **App-Switcher Privacy Blur:** Automatically mask the screen with a solid Neo-Brutalist cover when the app moves to the background / recent apps switcher.
* **Hide Balances Toggle:** Quick eye-icon toggle in the header to mask all monetary values as `••••`.

---

## 3. Backup, Restore & Native Share Export
* **CSV & Excel (`.xlsx`) Export:** Export transactions by date range (`Date`, `Account`, `Category`, `Subcategory`, `Note`, `Amount`, `Type`, `Currency`, `Tags`) and trigger the native Android/iOS Share Sheet.
* **Full SQLite / JSON Backup & Restore:** One-tap export of the entire database (plus optional zipped receipts) and safe restore with schema validation.
* **Cloud Sync (Optional):** Encrypted backup upload/restore via Google Drive or iCloud.

---

## 4. Mobile Ecosystem & Companion Features
* **PC Edit (Embedded LAN Web Server):**
  * Start a local Wi-Fi HTTP server on the phone (`http://192.168.x.x:8888`) with a 1-tap toggle.
  * Serves a Neo-Brutalist desktop web interface for bulk editing, keyboard-first entry, and wide-screen table sorting.
* **Native Home-Screen Widgets (Android AppWidget / iOS WidgetKit):**
  * **Quick-Add Widget:** 1-tap deep-link directly into the Expense composer.
  * **Monthly Budget Widget:** Live Neo-Brutalist progress bar of current month's spend vs. budget.

---

## 5. Performance, QA & Store Launch Checklist
- [ ] Stress-test list scrolling and SQLite queries with 10,000+ seeded transactions on mid-range Android & iOS devices.
- [ ] Audit touch targets (`>= 48dp`), contrast ratios, and TalkBack / VoiceOver labels.
- [x] Configure crash-safe database writes and automated weekly local backup reminders.
- [ ] Prepare **MoneyBook: Brutal Expense Ledger** store assets: adaptive Neo-Brutalist app icon, screenshots, feature graphic, and privacy policy.
- [ ] Build signed Android `.aab` (Google Play) and iOS `.ipa` (App Store / TestFlight) and tag `v1.0.0`.

---

## 6. Acceptance Criteria
- Users can export `.csv`/`.xlsx` via the native share sheet and restore a full backup with 100% fidelity.
- Biometric/PIN lock and app-switcher privacy blur work reliably across cold starts and backgrounding.
- Cold start takes under 1 second and the app operates 100% offline with zero data loss.