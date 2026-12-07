# Phase 4: Financial Analytics & Neo-Brutalist Charts

## 1. Objective
Deliver high-contrast, touch-interactive mobile charts and category drill-downs so users can analyze spending and income trends at a glance.

---

## 2. Analytics Engine
* **Period Controls:** Segmented control for **Weekly**, **Monthly**, **Annual**, and **Custom Date Range** (via native date-range picker).
* **Mode Toggle:** Switch between **Expense**, **Income**, and **Net Cashflow**.
* **SQLite Aggregations:** Indexed `GROUP BY` queries computing category totals, percentage shares, and transaction counts without loading full tables into memory.

---

## 3. Neo-Brutalist Mobile Charting
All charts are rendered via native Canvas / SVG (`react-native-svg` or Flutter `CustomPainter`) with zero soft gradients:
* **Touch-Interactive Donut Chart:**
  * Solid high-contrast fills separated by thick `3dp` `#121212` borders.
  * Tapping a slice pops it outward slightly, triggers a subtle haptic tick, and updates the bold center readout.
* **Ranked Category Breakdown:**
  * Sorted descending by amount with Category Badge, Percentage Pill, Chunky Progress Bar, and Tabular Amount.
* **Category Drill-Down Screen:**
  * Tapping any category opens a dedicated screen showing a 6-month Neo-Brutalist bar chart trend and the filtered transaction list for that category.

---

## 4. Implementation Tasks
- [x] Build `AnalyticsRepository` with indexed SQLite aggregation queries for all time periods.
- [x] Build the custom Neo-Brutalist **Donut Chart** with touch hit-testing and center readout.
- [x] Build the **Ranked Category List** with chunky progress bars.
- [x] Build the **Category Drill-Down Screen** with a 6-month trend bar chart and transaction list.
- [x] Add brutalist empty-state cards when a period has no transactions.

---

## 5. Acceptance Criteria
- Donut chart slices sum to 100% and match the ranked category list totals exactly.
- Tapping a slice or category row smoothly navigates to the underlying transactions.
- Switching periods or modes updates charts instantaneously with no frame drops.