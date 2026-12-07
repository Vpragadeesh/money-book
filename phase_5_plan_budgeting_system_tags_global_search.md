# Phase 5: Budgeting System, Tags & Global Search

## 1. Objective
Give mobile users proactive spending control via monthly category budgets, flexible `#tag` organization, and fast multi-filter global search.

---

## 2. Budgeting System
* **Overall & Category Budgets:** Set a global monthly cap and/or per-category limits.
* **Real-Time Progress Cards:**
  * Chunky Neo-Brutalist progress bars displaying `Spent / Limit`, `Remaining`, and `% Used`.
  * **Threshold States:**
    * `0% – 79%`: Acid Lime (`#C6F135`)
    * `80% – 99%`: Acid Yellow (`#FFD100`) + `"NEARING LIMIT"` badge
    * `100%+`: Signal Coral (`#FF5E5B`) + `"OVER BUDGET"` rotated stamp
* **Daily Burn Rate:** Displays recommended daily spend remaining for the rest of the cycle.
* **Copy Previous Month:** One-tap button to roll over last month's budget targets.
* **Local Budget Alerts:** Optional local push notification when a newly logged expense pushes a category past 80% or 100%.

---

## 3. Tags System
* **Multi-Tag Assignment:** Attach multiple `#tags` (`#trip`, `#work`, `#reimbursable`) inside the Transaction Composer.
* **Tag Autocomplete:** Inline chip suggestions as the user types; create new tags on the fly.
* **Quick-Filter Rail:** Horizontally scrollable `#tag` pill rail above the Daily Ledger for 1-tap filtering.

---

## 4. Global Search & Multi-Filter Screen
* **Dedicated Search Screen:** Accessible from the top header magnifying glass icon.
* **Instant SQLite Search:** Matches Notes, Memos, Category Names, Account Names, and `#tags`.
* **Filter Bottom Sheet:** Combine filters for Transaction Type, Date Range, Amount Range (`Min`–`Max`), Accounts, and Categories.
* **Filtered Summary Bar:** Sticky footer showing total Income, Expense, and Net for the active search results.

---

## 5. Implementation Tasks
- [x] Implement `BudgetRepository` for CRUD, monthly rollover, and real-time spend calculation.
- [x] Build the **Budgets Tab / Screen** with progress cards, threshold stamps, and the **Edit Budgets Bottom Sheet**.
- [x] Integrate `#tag` chip input into the Transaction Composer and Quick-Filter Rail.
- [x] Build the **Global Search Screen** and **Advanced Filter Bottom Sheet**.

---

## 6. Acceptance Criteria
- Logging an expense immediately updates the corresponding budget bar and triggers warning states at 80% and 100%.
- Combining text, `#tag`, account, and date-range filters returns accurate results and updates the summary bar in under 100ms.