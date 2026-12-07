# Privacy Policy — MoneyBook: Brutal Expense Ledger

**Effective Date:** December 7, 2026

MoneyBook is a **100% offline, local-first personal expense ledger**. Your financial data belongs solely to you and never leaves your device unless you explicitly export or share it.

## 1. Data Collected & Stored
* **Financial Ledger Data:** Accounts, transactions, categories, tags, budgets, recurring rules, bookmarks, and receipt attachment references are stored exclusively in an on-device SQLite database (`moneybook.db`).
* **Security Preferences:** Optional App Lock PINs are stored locally as salted SHA-256 hashes; biometric authentication uses your operating system's native prompt (`BiometricPrompt` on Android, `Face ID` / `Touch ID` on iOS) and never accesses or stores raw biometric templates.

## 2. Zero Telemetry, Zero Ads, Zero Cloud Tracking
* MoneyBook contains **no analytics SDKs, no crash-reporting trackers, no advertising networks, and no third-party servers**.
* Optional LAN PC Edit (when enabled by you) binds strictly to your local Wi-Fi network so you can edit your own database from your desktop browser.

## 3. Exports & Backups
* When you export `.csv`, `.xlsx`, or `.json` backups via your device's Share Sheet, the generated file is handed directly to the app or destination you choose.

## 4. Data Deletion
* Deleting entries inside the app removes them from your local SQLite database. Uninstalling MoneyBook permanently deletes all locally stored database files.
