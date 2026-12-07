/**
 * SQLite schema v1 — Phase 1 spec §3.
 * All amounts are INTEGER minor units (cents). `date_iso` is an ISO-8601
 * text timestamp; `month_key` is `YYYY-MM` in budgets.
 */
export const SCHEMA_V1_SQL: string[] = [
  `CREATE TABLE IF NOT EXISTS account_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK (type IN ('asset', 'liability')),
    sort_order INTEGER NOT NULL DEFAULT 0
  );`,

  `CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL REFERENCES account_groups(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    initial_balance_cents INTEGER NOT NULL DEFAULT 0 CHECK (typeof(initial_balance_cents) = 'integer'),
    current_balance_cents INTEGER NOT NULL DEFAULT 0 CHECK (typeof(current_balance_cents) = 'integer'),
    is_hidden INTEGER NOT NULL DEFAULT 0 CHECK (is_hidden IN (0, 1)),
    credit_limit_cents INTEGER CHECK (credit_limit_cents IS NULL OR typeof(credit_limit_cents) = 'integer'),
    statement_day INTEGER CHECK (statement_day IS NULL OR statement_day BETWEEN 1 AND 31),
    payment_day INTEGER CHECK (payment_day IS NULL OR payment_day BETWEEN 1 AND 31),
    linked_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL
  );`,

  `CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    icon TEXT,
    color TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
  );`,

  `CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer')),
    amount_cents INTEGER NOT NULL CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
    fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (typeof(fee_cents) = 'integer' AND fee_cents >= 0),
    account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    to_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    date_iso TEXT NOT NULL,
    note TEXT,
    memo TEXT,
    receipt_path TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    color TEXT
  );`,

  `CREATE TABLE IF NOT EXISTS transaction_tags (
    transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (transaction_id, tag_id)
  );`,

  `CREATE TABLE IF NOT EXISTS budgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER REFERENCES categories(id) ON DELETE CASCADE,
    month_key TEXT NOT NULL,
    limit_cents INTEGER NOT NULL CHECK (typeof(limit_cents) = 'integer' AND limit_cents >= 0),
    UNIQUE (category_id, month_key)
  );`,

  `CREATE TABLE IF NOT EXISTS recurring_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_json TEXT NOT NULL,
    frequency TEXT NOT NULL,
    next_run_date TEXT NOT NULL,
    installments_total INTEGER,
    installments_done INTEGER NOT NULL DEFAULT 0
  );`,

  `CREATE TABLE IF NOT EXISTS bookmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    label TEXT NOT NULL,
    template_json TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );`,

  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );`,

  `CREATE INDEX IF NOT EXISTS idx_accounts_group_id ON accounts(group_id);`,
  `CREATE INDEX IF NOT EXISTS idx_transactions_date_iso ON transactions(date_iso);`,
  `CREATE INDEX IF NOT EXISTS idx_transactions_account_date ON transactions(account_id, date_iso);`,
  `CREATE INDEX IF NOT EXISTS idx_transactions_category_id ON transactions(category_id);`,
  `CREATE INDEX IF NOT EXISTS idx_categories_parent_id ON categories(parent_id);`,
  `CREATE INDEX IF NOT EXISTS idx_transaction_tags_tag_id ON transaction_tags(tag_id);`,
];

/** Pragmas that must run outside any transaction (WAL cannot be toggled mid-transaction). */
export const INITIAL_PRAGMAS: string[] = [
  'PRAGMA journal_mode = WAL;',
  'PRAGMA foreign_keys = ON;',
  'PRAGMA synchronous = NORMAL;',
];

/** SQLite schema v2 — Standalone notes/memos table. */
export const SCHEMA_V2_SQL: string[] = [
  `CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    date_iso TEXT NOT NULL,
    is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_notes_date_iso ON notes(date_iso);`,
];
