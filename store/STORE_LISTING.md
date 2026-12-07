# Store Listing — MoneyBook: Brutal Expense Ledger

## App Identity
* **App Name:** MoneyBook: Brutal Expense Ledger
* **Package / Bundle ID:** `com.moneybook.moneybook`
* **Version:** `1.0.0`
* **Primary Category:** Finance

## Short Description (80 chars)
Offline double-entry expense ledger with Neo-Brutalist UI, budgets & analytics.

## Full Description
**MoneyBook** is a zero-cloud, offline-first personal finance ledger designed for speed, precision, and tactile clarity.

* **Double-Entry Accuracy:** Every amount is stored as exact integer cents in local SQLite (WAL mode) — zero floating-point drift across Accounts, Transfers, Credit Cards, and Net Worth.
* **5-Second Logging:** Acid Yellow `+` FAB opens a custom Neo-Brutalist arithmetic keypad (`450 ÷ 3 + 50`), multi-tag `#chip` autocomplete, and 1-tap Bookmarks.
* **Daily, Calendar & Monthly Views:** Swipe between periods, configure custom salary paydays (`D1–D31`), and swipe rows to duplicate or delete.
* **Credit Card Cycles & EMI:** Separate Payable vs. Outstanding card balances with 1-tap Pay Bill settlement and automated `[1/12]` EMI installments.
* **Budgets & Charts:** Interactive Donut & 6-month Bar charts, category drill-downs, and chunky budget bars with 80% warning & 100% Over-Budget stamps.
* **Private & Portable:** 4–6 digit PIN & Biometric lock, App-Switcher Privacy Cover, Hide Balances (`••••`), plus `.csv`, `.xlsx`, and checksummed `.json` backup/restore.

## Pre-Release Build & Verification Checklist
1. Capture device screenshots (Accounts, Daily Ledger, Arithmetic Keypad, Donut Analytics, Budgets, OLED Dark Mode) on Android & iOS simulators/devices.
2. Android Play Store release `.aab`:
   ```bash
   cd android && ./gradlew bundleRelease
   ```
   *(Configure production release signing keystore in `android/app/build.gradle` before Play Console upload.)*
3. iOS App Store `.ipa`:
   ```bash
   npx expo prebuild --platform ios && npx expo run:ios --configuration Release
   ```
   *(Requires macOS + Xcode + Apple Developer Team signing.)*
