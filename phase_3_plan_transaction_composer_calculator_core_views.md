# Phase 3: Transaction Composer, Inline Calculator & Core Views

## 1. Objective
Deliver the core daily mobile experience: a thumb-friendly transaction composer with a custom Neo-Brutalist arithmetic keypad, swipe actions, and the **Daily**, **Calendar**, and **Monthly** ledger views.

---

## 2. Mobile Transaction Composer & Inline Calculator
* **Full-Screen Modal / Bottom Sheet:** Launched from the persistent Acid Yellow `+` FAB.
* **Segmented Type Switcher:** Bold 3-way toggle (`EXPENSE` | `INCOME` | `TRANSFER`).
* **Custom Neo-Brutalist Arithmetic Keypad:**
  * Replaces the system numeric keyboard when the amount field is focused.
  * Supports `0–9`, `.`, `+`, `-`, `×`, `÷`, `=`, `C`, `⌫`, and haptic key taps.
  * Evaluates inline expressions (e.g., `450 / 3 + 50 = 200`) safely without `eval()`.
* **Thumb-Friendly Pickers:**
  * Native Date & Time picker (pre-fills selected Calendar date if opened from Calendar view).
  * Bottom-sheet pickers for Account (and `To Account` + `Fee` in Transfer mode) and Category / Sub-Category grid.
  * Note & Memo text inputs.
* **Save & Continue:** Secondary action to save and reset the form for rapid back-to-back logging.

---

## 3. Core Ledger Views (Transactions Tab)
* **Top Summary Strip:** Displays selected period's **Income**, **Expense**, and **Net Total**.
* **Month Switcher & Swipe Navigation:** `< PREV | MONTH YEAR | NEXT >` header plus horizontal swipe gestures and configurable month start day (e.g., 1st or salary payday).
* **Daily View:** Virtualized `FlatList`/`ListView` grouped by date headers with daily subtotals and swipe-to-delete / swipe-to-duplicate row actions.
* **Calendar View:** 7-column mobile calendar grid showing compact daily income/expense totals; tapping a day opens a bottom sheet of that day's entries with a quick `+ ADD` button.
* **Monthly View:** 12-month annual comparison list; tapping a month jumps directly to its Daily ledger.

---

## 4. Category Manager
* Pre-seeded default categories with bold geometric icons and brutalist color tags.
* Drag-to-reorder, add, edit, and delete categories.
* Global toggle to enable or disable **Sub-Categories**.

---

## 5. Implementation Tasks
- [x] Build `CalculatorEngine` (safe math parser) and the custom Neo-Brutalist keypad component.
- [x] Build the `TransactionComposerScreen` supporting Add, Edit, Delete, and Save & Continue.
- [x] Implement **Daily**, **Calendar**, and **Monthly** sub-views with virtualized scrolling.
- [x] Implement Month Switcher and Custom Start Date preference logic.
- [x] Build the **Category Manager** screen with drag-to-reorder and icon/color pickers.

---

## 6. Acceptance Criteria
- Users can log an expense in under 5 seconds one-handed using the FAB and custom keypad.
- Switching between Daily, Calendar, and Monthly views stays synchronized with the selected month.
- Scrolling through 1,000+ transactions maintains a steady 60fps.