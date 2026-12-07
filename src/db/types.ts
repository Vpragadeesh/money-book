/**
 * Minimal async SQL surface used by the migration runner, seed, and repositories.
 * expo-sqlite's `SQLiteDatabase` satisfies this shape (see client.ts casting).
 */
export interface SqlDatabase {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: unknown[]): Promise<SqlRunResult>;
  getFirstAsync<T>(sql: string, params?: unknown[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface SqlRunResult {
  lastInsertRowid?: number | bigint;
  lastInsertRowId?: number | bigint;
  changes: number | bigint;
}

export type AccountGroupType = 'asset' | 'liability';
export type TransactionType = 'income' | 'expense' | 'transfer';
export type CategoryType = 'income' | 'expense';

export interface AccountGroup {
  id: number;
  name: string;
  type: AccountGroupType;
  sortOrder: number;
}

export interface Account {
  id: number;
  groupId: number;
  groupName: string;
  groupType: AccountGroupType;
  name: string;
  currency: string;
  initialBalanceCents: number;
  currentBalanceCents: number;
  isHidden: boolean;
  creditLimitCents: number | null;
  statementDay: number | null;
  paymentDay: number | null;
  linkedAccountId: number | null;
}

export interface CreateAccountInput {
  groupId: number;
  name: string;
  currency?: string;
  initialBalanceCents?: number;
  isHidden?: boolean;
  creditLimitCents?: number | null;
  statementDay?: number | null;
  paymentDay?: number | null;
  linkedAccountId?: number | null;
}

export interface UpdateAccountInput {
  groupId?: number;
  name?: string;
  currency?: string;
  initialBalanceCents?: number;
  isHidden?: boolean;
  creditLimitCents?: number | null;
  statementDay?: number | null;
  paymentDay?: number | null;
  linkedAccountId?: number | null;
}

export interface AccountGroupSection {
  group: AccountGroup;
  accounts: Account[];
  totalBalanceCents: number;
}

export interface NetWorthSummary {
  assetsCents: number;
  liabilitiesCents: number;
  netWorthCents: number;
}

export interface Transaction {
  id: number;
  type: TransactionType;
  amountCents: number;
  feeCents: number;
  accountId: number;
  toAccountId: number | null;
  categoryId: number | null;
  dateIso: string;
  note: string | null;
  memo: string | null;
  receiptPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionWithDetails extends Transaction {
  accountName: string;
  toAccountName: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  tags?: Tag[];
}

export interface CreateTransactionInput {
  type: TransactionType;
  amountCents: number;
  feeCents?: number;
  accountId: number;
  toAccountId?: number | null;
  categoryId?: number | null;
  dateIso?: string;
  note?: string | null;
  memo?: string | null;
  receiptPath?: string | null;
  tagNames?: string[];
}

export interface UpdateTransactionInput {
  type?: TransactionType;
  amountCents?: number;
  feeCents?: number;
  accountId?: number;
  toAccountId?: number | null;
  categoryId?: number | null;
  dateIso?: string;
  note?: string | null;
  memo?: string | null;
  receiptPath?: string | null;
  tagNames?: string[];
}

export interface AccountMonthlyNetFlow {
  monthKey: string;
  inflowCents: number;
  outflowCents: number;
  netFlowCents: number;
}

export interface ReconcileBalanceResult {
  deltaCents: number;
  account: Account;
  transaction: Transaction | null;
}

export interface Category {
  id: number;
  parentId: number | null;
  name: string;
  type: CategoryType;
  icon: string | null;
  color: string | null;
  sortOrder: number;
}

export interface CreateCategoryInput {
  parentId?: number | null;
  name: string;
  type: CategoryType;
  icon?: string | null;
  color?: string | null;
}

export interface UpdateCategoryInput {
  parentId?: number | null;
  name?: string;
  icon?: string | null;
  color?: string | null;
}

export interface PeriodSummary {
  incomeCents: number;
  expenseCents: number;
  netCents: number;
}

export interface DailyTotal {
  dateKey: string;
  incomeCents: number;
  expenseCents: number;
  transactionCount: number;
}

export interface MonthlyTotal {
  monthKey: string;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  transactionCount: number;
}

export interface Tag {
  id: number;
  name: string;
  color: string | null;
}

export type BudgetThresholdState = 'ok' | 'warning' | 'over';

export interface BudgetProgress {
  id: number;
  categoryId: number | null;
  categoryName: string;
  categoryIcon: string | null;
  categoryColor: string | null;
  monthKey: string;
  limitCents: number;
  spentCents: number;
  remainingCents: number;
  percentUsed: number;
  threshold: BudgetThresholdState;
  recommendedDailyCents: number;
}

export interface MonthlyBudgetsOverview {
  monthKey: string;
  totalDays: number;
  remainingDays: number;
  overall: BudgetProgress | null;
  categories: BudgetProgress[];
}

export interface BudgetAlertEvent {
  categoryId: number | null;
  categoryName: string;
  threshold: 'warning' | 'over';
  percentUsed: number;
}

export interface TransactionSearchFilters {
  query?: string;
  types?: TransactionType[];
  startDate?: string;
  endDate?: string;
  minAmountCents?: number;
  maxAmountCents?: number;
  accountIds?: number[];
  categoryIds?: number[];
  tagIds?: number[];
}

export interface TransactionSearchResult {
  transactions: TransactionWithDetails[];
  incomeCents: number;
  expenseCents: number;
  netCents: number;
  count: number;
}

export type RecurrenceFrequency =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'end_of_month'
  | 'yearly';

export interface TransactionTemplate {
  type: TransactionType;
  amountCents: number;
  feeCents?: number;
  accountId: number;
  toAccountId?: number | null;
  categoryId?: number | null;
  note?: string | null;
  memo?: string | null;
  tagNames?: string[];
  isInstallment?: boolean;
  totalAmountCents?: number;
}

export interface RecurringRule {
  id: number;
  template: TransactionTemplate;
  frequency: RecurrenceFrequency;
  nextRunDate: string;
  installmentsTotal: number | null;
  installmentsDone: number;
}

export interface Bookmark {
  id: number;
  label: string;
  template: TransactionTemplate;
  sortOrder: number;
}

export interface Note {
  id: number;
  title: string;
  body: string;
  dateIso: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateNoteInput {
  title?: string;
  body: string;
  dateIso: string;
  isPinned?: boolean;
}

export interface UpdateNoteInput {
  title?: string;
  body?: string;
  dateIso?: string;
  isPinned?: boolean;
}

export interface TagWithUsageCount extends Tag {
  transactionCount: number;
}

export interface AccountGroupTotalRow {
  groupId: number;
  groupName: string;
  groupType: AccountGroupType;
  expenseCents: number;
  incomeCents: number;
}

export interface TotalTabSummary {
  expenseCents: number;
  prevExpenseCents: number;
  comparedExpensePct: number | null;
  transferCents: number;
  byGroup: AccountGroupTotalRow[];
}

export type StartScreenOption =
  | 'accounts'
  | 'daily'
  | 'calendar'
  | 'monthly'
  | 'total'
  | 'note'
  | 'stats'
  | 'budgets';

export type WeeklyStartDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;
