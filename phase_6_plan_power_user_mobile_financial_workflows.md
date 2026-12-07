# Phase 6: Power-User Mobile Financial Workflows

## 1. Objective
Achieve deep feature parity with Realbyte's Money Manager by adding Credit Card billing cycles, automated recurrences/installments, 1-tap bookmarks, native camera receipt capture, and multi-currency support.

---

## 2. Credit Card Billing Engine
* **Card Configuration:** `Statement Closing Day`, `Payment Due Day`, `Credit Limit`, and `Linked Settlement Bank Account`.
* **Dual Balance Display:**
  * **Payable (Current Bill):** Unpaid balance from the closed statement cycle.
  * **Outstanding (Unbilled):** Spending accrued after the closing date for the next cycle.
* **1-Tap Card Settlement:** "Pay Bill" button pre-fills a Transfer from the linked bank account to the Credit Card for the exact payable amount.

---

## 3. Recurrence & Installments (EMI)
* **Recurring Rules:** Automate fixed entries (Salary, Rent, Subscriptions) on `Daily`, `Weekly`, `Monthly`, `End-of-Month`, or `Yearly` schedules.
* **Installments (EMI):** Split a purchase across $N$ months (e.g., 6 or 12 months), automatically scheduling future entries with `[1/12]`, `[2/12]` prefixes.
* **Mobile Scheduler:** Runs on app launch and via native background fetch (`WorkManager` on Android / `BGTaskScheduler` on iOS) to post due entries and send an optional local notification.

---

## 4. Bookmarks, Camera Receipts & Multi-Currency
* **1-Tap Bookmarks:** Save frequent transactions as templates; accessible from the More tab and a quick-bar inside the Transaction Composer.
* **Native Receipt Capture:** Use device Camera or Photo Library to attach receipts, compress images to local app storage, and view them in a pinch-to-zoom brutalist lightbox.
* **Multi-Currency:** Base display currency with per-account foreign currencies and editable exchange rates so Net Worth and Stats convert accurately.

---

## 5. Implementation Tasks
- [x] Extend Credit Card accounts with statement/payment cycle math and the "Pay Bill" settlement flow.
- [x] Build `RecurrenceService`, background task registration, and the **Recurring & Installments Manager** screen.
- [x] Implement **1-Tap Bookmarks** CRUD and quick-log actions.
- [x] Integrate native Camera / Gallery picker with local image compression for **Receipt Attachments**.
- [x] Implement `CurrencyService` for base-currency conversion across totals and charts.

---

## 6. Acceptance Criteria
- Credit Card accounts accurately separate **Payable** vs. **Outstanding** balances based on closing date.
- Due recurring transactions and installment legs post automatically without duplicates.
- Receipt photos capture, compress, and load cleanly offline from local device storage.