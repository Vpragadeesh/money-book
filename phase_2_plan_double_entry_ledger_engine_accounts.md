# Phase 2: Core Double-Entry Ledger Engine & Accounts Management

## 1. Objective
Build the atomic SQLite double-entry accounting engine and the mobile **Accounts** tab so every transaction updates Assets, Liabilities, and Net Worth in real time with zero floating-point drift.

---

## 2. Double-Entry Accounting Rules
Every mutation executes inside a single SQLite `BEGIN TRANSACTION ... COMMIT` block using integer minor units (cents/paise):

* **Income (`account_id`, `amount_cents`):**
  * `account.current_balance_cents += amount_cents`
* **Expense (`account_id`, `amount_cents`):**
  * `account.current_balance_cents -= amount_cents` (for Credit Cards/Liabilities, increases owed balance).
* **Transfer (`account_id` → `to_account_id`, `amount_cents`, `fee_cents`):**
  * `from_account.current_balance_cents -= (amount_cents + fee_cents)`
  * `to_account.current_balance_cents += amount_cents`
* **Edit / Delete:**
  * Atomically reverse the previous ledger effect before applying the updated entry (or deleting).

---

## 3. Mobile Accounts Tab Features
* **Sticky Net Worth Banner:** High-contrast Neo-Brutalist header displaying **Assets**, **Liabilities**, and **Net Worth** (`Assets - Liabilities`).
* **Grouped Account Lists:** Collapsible sections for `Cash`, `Bank Accounts`, `Credit Cards`, `Debit Cards`, `Savings`, and `Loans`.
* **Account Bottom Sheet (CRUD):** Create, rename, change group, set initial balance, or hide/archive closed accounts without losing history.
* **Balance Reconciliation:** "Adjust Balance" action that posts a reconciliation entry to match a real bank statement.
* **Account Detail Screen:** Tapping any account pushes a native stack screen showing that account's filtered transaction history and monthly net flow.

---

## 4. Implementation Tasks
- [x] Implement `LedgerRepository` with atomic SQLite transactions: `createTransaction`, `updateTransaction`, `deleteTransaction`, `recalculateAllBalances`.
- [x] Implement `AccountRepository` for grouped queries, Net Worth aggregation, and balance reconciliation.
- [x] Build the **Accounts Tab** screen with pull-to-refresh, sticky Net Worth banner, and grouped brutalist cards.
- [x] Build the **Add / Edit Account Bottom Sheet** with numeric keyboard support and archive toggle.
- [x] Write unit tests verifying balance integrity across Income, Expense, Transfer, Edit, and Delete sequences.

---

## 5. Acceptance Criteria
- Creating, editing, or deleting any transaction updates affected account balances and Net Worth immediately.
- Transfers between accounts leave Net Worth unchanged (minus any transfer fee).
- Unit test suite for `LedgerRepository` passes 100% with zero rounding errors.