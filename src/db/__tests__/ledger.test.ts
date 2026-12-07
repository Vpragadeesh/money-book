import { AccountRepository } from '../AccountRepository';
import { LedgerRepository } from '../LedgerRepository';
import { runMigrations } from '../migrations';
import { seedDefaults } from '../seed';
import type { SqlDatabase } from '../types';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

function openTestDb(): { db: SqlDatabase; raw: InstanceType<typeof DatabaseSync> } {
  const raw = new DatabaseSync(':memory:');
  const db: SqlDatabase = {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async runAsync(sql: string, params: unknown[] = []) {
      const result = raw.prepare(sql).run(...(params as never[]));
      return {
        lastInsertRowid: result.lastInsertRowid,
        changes: Number(result.changes),
      };
    },
    async getFirstAsync<T>(sql: string, params: unknown[] = []) {
      return (raw.prepare(sql).get(...(params as never[])) as T | undefined) ?? null;
    },
    async getAllAsync<T>(sql: string, params: unknown[] = []) {
      return raw.prepare(sql).all(...(params as never[])) as T[];
    },
  };
  return { db, raw };
}

async function setupSeededRepos() {
  const { db, raw } = openTestDb();
  await runMigrations(db);
  await seedDefaults(db);
  const accounts = new AccountRepository(db);
  const ledger = new LedgerRepository(db);
  const groups = await accounts.listGroups();
  const groupByName = new Map(groups.map((g) => [g.name, g]));
  return { db, raw, accounts, ledger, groupByName };
}

describe('LedgerRepository & AccountRepository (Phase 2)', () => {
  it('updates balances and Net Worth across Income, Expense, and Transfer', async () => {
    const { accounts, ledger, groupByName } = await setupSeededRepos();

    const bank = await accounts.createAccount({
      groupId: groupByName.get('Bank Accounts')!.id,
      name: 'Main Checking',
      initialBalanceCents: 100_000, // 1,000.00
    });
    const cash = await accounts.createAccount({
      groupId: groupByName.get('Cash')!.id,
      name: 'Wallet',
      initialBalanceCents: 5_000, // 50.00
    });
    const card = await accounts.createAccount({
      groupId: groupByName.get('Credit Cards')!.id,
      name: 'Rewards Visa',
      initialBalanceCents: 0,
    });

    expect(await accounts.getNetWorthSummary()).toEqual({
      assetsCents: 105_000,
      liabilitiesCents: 0,
      netWorthCents: 105_000,
    });

    // Income into Bank: +25,000
    await ledger.createTransaction({
      type: 'income',
      amountCents: 25_000,
      accountId: bank.id,
      dateIso: '2026-12-01T10:00:00.000Z',
      note: 'Freelance payout',
    });

    // Expense on Credit Card: -12,345 (liability increases to 12,345)
    await ledger.createTransaction({
      type: 'expense',
      amountCents: 12_345,
      accountId: card.id,
      dateIso: '2026-12-02T12:00:00.000Z',
      note: 'Groceries',
    });

    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(125_000);
    expect((await accounts.getAccountById(card.id))!.currentBalanceCents).toBe(-12_345);
    expect(await accounts.getNetWorthSummary()).toEqual({
      assetsCents: 130_000,
      liabilitiesCents: 12_345,
      netWorthCents: 117_655,
    });

    // Fee-free Transfer from Bank -> Wallet: Net Worth stays 117,655
    await ledger.createTransaction({
      type: 'transfer',
      amountCents: 10_000,
      accountId: bank.id,
      toAccountId: cash.id,
      dateIso: '2026-12-03T09:00:00.000Z',
      note: 'ATM withdrawal',
    });

    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(115_000);
    expect((await accounts.getAccountById(cash.id))!.currentBalanceCents).toBe(15_000);
    expect(await accounts.getNetWorthSummary()).toEqual({
      assetsCents: 130_000,
      liabilitiesCents: 12_345,
      netWorthCents: 117_655,
    });

    // Transfer with fee from Bank -> Credit Card (paying down debt):
    // Assets drop by (12,345 + 150), Liabilities drop by 12,345 -> Net Worth drops by fee (150)
    await ledger.createTransaction({
      type: 'transfer',
      amountCents: 12_345,
      feeCents: 150,
      accountId: bank.id,
      toAccountId: card.id,
      dateIso: '2026-12-04T15:00:00.000Z',
      note: 'Pay card statement',
    });

    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(102_505);
    expect((await accounts.getAccountById(card.id))!.currentBalanceCents).toBe(0);
    expect(await accounts.getNetWorthSummary()).toEqual({
      assetsCents: 117_505,
      liabilitiesCents: 0,
      netWorthCents: 117_505,
    });
  });

  it('atomically reverses previous effect on Edit and Delete across types and accounts', async () => {
    const { accounts, ledger, groupByName } = await setupSeededRepos();

    const bank = await accounts.createAccount({
      groupId: groupByName.get('Bank Accounts')!.id,
      name: 'Checking',
      initialBalanceCents: 50_000,
    });
    const savings = await accounts.createAccount({
      groupId: groupByName.get('Savings')!.id,
      name: 'Vault',
      initialBalanceCents: 20_000,
    });

    // Start with an expense on bank
    const tx = await ledger.createTransaction({
      type: 'expense',
      amountCents: 5_000,
      accountId: bank.id,
      dateIso: '2026-12-05T08:00:00.000Z',
    });
    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(45_000);

    // Edit amount on same account
    await ledger.updateTransaction(tx.id, { amountCents: 7_500 });
    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(42_500);

    // Edit type from expense -> transfer (bank -> savings, with fee 100)
    await ledger.updateTransaction(tx.id, {
      type: 'transfer',
      amountCents: 10_000,
      feeCents: 100,
      toAccountId: savings.id,
    });
    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(39_900);
    expect((await accounts.getAccountById(savings.id))!.currentBalanceCents).toBe(30_000);

    // Edit back from transfer -> income on savings (auto-clears toAccountId and feeCents)
    const edited = await ledger.updateTransaction(tx.id, {
      type: 'income',
      accountId: savings.id,
      amountCents: 2_000,
    });
    expect(edited.toAccountId).toBeNull();
    expect(edited.feeCents).toBe(0);
    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(50_000);
    expect((await accounts.getAccountById(savings.id))!.currentBalanceCents).toBe(22_000);

    // Invalid edit rolls back cleanly without corrupting balances
    await expect(ledger.updateTransaction(tx.id, { amountCents: 0 })).rejects.toThrow();
    expect((await accounts.getAccountById(savings.id))!.currentBalanceCents).toBe(22_000);

    // Delete reverses the income back to initial balances
    await ledger.deleteTransaction(tx.id);
    expect(await ledger.getTransactionById(tx.id)).toBeNull();
    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(50_000);
    expect((await accounts.getAccountById(savings.id))!.currentBalanceCents).toBe(20_000);
  });

  it('recalculates all balances accurately from initial balance + transactions', async () => {
    const { raw, accounts, ledger, groupByName } = await setupSeededRepos();

    const bank = await accounts.createAccount({
      groupId: groupByName.get('Bank Accounts')!.id,
      name: 'Bank',
      initialBalanceCents: 10_000,
    });
    const cash = await accounts.createAccount({
      groupId: groupByName.get('Cash')!.id,
      name: 'Cash',
      initialBalanceCents: 1_000,
    });

    await ledger.createTransaction({ type: 'income', amountCents: 3_333, accountId: bank.id });
    const t2 = await ledger.createTransaction({
      type: 'expense',
      amountCents: 444,
      accountId: cash.id,
    });
    await ledger.createTransaction({
      type: 'transfer',
      amountCents: 2_500,
      feeCents: 25,
      accountId: bank.id,
      toAccountId: cash.id,
    });
    await ledger.deleteTransaction(t2.id);

    // Corrupt balances directly in SQLite to simulate drift/recovery
    raw.exec('UPDATE accounts SET current_balance_cents = 999999;');

    const updatedCount = await ledger.recalculateAllBalances();
    expect(updatedCount).toBe(2);
    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(
      10_000 + 3_333 - 2_525,
    );
    expect((await accounts.getAccountById(cash.id))!.currentBalanceCents).toBe(1_000 + 2_500);
  });

  it('reconciles balance via adjustment entry and preserves history on initial-balance edit', async () => {
    const { accounts, ledger, groupByName } = await setupSeededRepos();

    const bank = await accounts.createAccount({
      groupId: groupByName.get('Bank Accounts')!.id,
      name: 'Bank',
      initialBalanceCents: 10_000,
    });
    await ledger.createTransaction({
      type: 'expense',
      amountCents: 2_000,
      accountId: bank.id,
      dateIso: '2026-12-01T10:00:00.000Z',
    });

    // Current is 8,000; statement says 7,500 -> posts expense of 500
    const down = await accounts.reconcileBalance(bank.id, 7_500, {
      dateIso: '2026-12-06T10:00:00.000Z',
    });
    expect(down.deltaCents).toBe(-500);
    expect(down.transaction?.type).toBe('expense');
    expect(down.transaction?.amountCents).toBe(500);
    expect(down.account.currentBalanceCents).toBe(7_500);

    // Reconcile to same balance -> no-op
    const noop = await accounts.reconcileBalance(bank.id, 7_500);
    expect(noop.deltaCents).toBe(0);
    expect(noop.transaction).toBeNull();

    // Updating initial balance shifts current balance by the delta
    const shifted = await accounts.updateAccount(bank.id, { initialBalanceCents: 15_000 });
    expect(shifted.currentBalanceCents).toBe(12_500);

    // Recalculate confirms exact consistency
    await ledger.recalculateAllBalances();
    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(12_500);
  });

  it('groups accounts, handles hidden accounts, computes monthly net flow, and serializes concurrent writes', async () => {
    const { accounts, ledger, groupByName } = await setupSeededRepos();

    const bank = await accounts.createAccount({
      groupId: groupByName.get('Bank Accounts')!.id,
      name: 'Bank',
      initialBalanceCents: 0,
    });
    const oldCard = await accounts.createAccount({
      groupId: groupByName.get('Credit Cards')!.id,
      name: 'Old Card',
      initialBalanceCents: -1_000,
    });

    // Archive Old Card
    await accounts.setAccountHidden(oldCard.id, true);

    const visibleGroups = await accounts.getGroupedAccounts({ includeHidden: false });
    expect(visibleGroups).toHaveLength(6);
    expect(visibleGroups.find((s) => s.group.name === 'Credit Cards')?.accounts).toHaveLength(0);

    const allGroups = await accounts.getGroupedAccounts({ includeHidden: true });
    expect(allGroups.find((s) => s.group.name === 'Credit Cards')?.accounts).toHaveLength(1);

    // Concurrent writes serialize cleanly inside the transaction queue
    await Promise.all([
      ledger.createTransaction({
        type: 'income',
        amountCents: 10_000,
        accountId: bank.id,
        dateIso: '2026-12-01T00:00:00.000Z',
      }),
      ledger.createTransaction({
        type: 'expense',
        amountCents: 2_500,
        accountId: bank.id,
        dateIso: '2026-12-02T00:00:00.000Z',
      }),
      ledger.createTransaction({
        type: 'transfer',
        amountCents: 1_000,
        feeCents: 50,
        accountId: bank.id,
        toAccountId: oldCard.id,
        dateIso: '2026-12-03T00:00:00.000Z',
      }),
      // Previous month entry should not appear in 2026-12 monthly net flow
      ledger.createTransaction({
        type: 'income',
        amountCents: 50_000,
        accountId: bank.id,
        dateIso: '2026-11-28T00:00:00.000Z',
      }),
    ]);

    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(56_450);
    expect((await accounts.getAccountById(oldCard.id))!.currentBalanceCents).toBe(0);

    const bankFlow = await accounts.getAccountMonthlyNetFlow(bank.id, '2026-12');
    expect(bankFlow).toEqual({
      monthKey: '2026-12',
      inflowCents: 10_000,
      outflowCents: 3_550,
      netFlowCents: 6_450,
    });

    const cardFlow = await accounts.getAccountMonthlyNetFlow(oldCard.id, '2026-12');
    expect(cardFlow).toEqual({
      monthKey: '2026-12',
      inflowCents: 1_000,
      outflowCents: 0,
      netFlowCents: 1_000,
    });

    const bankHistory = await accounts.getAccountTransactions(bank.id, { monthKey: '2026-12' });
    expect(bankHistory).toHaveLength(3);
    expect(bankHistory[0].dateIso).toBe('2026-12-03T00:00:00.000Z');
    expect(bankHistory[0].toAccountName).toBe('Old Card');
  });

  it('rejects invalid transaction inputs without mutating balances', async () => {
    const { accounts, ledger, groupByName } = await setupSeededRepos();
    const bank = await accounts.createAccount({
      groupId: groupByName.get('Bank Accounts')!.id,
      name: 'Bank',
      initialBalanceCents: 5_000,
    });

    await expect(
      ledger.createTransaction({ type: 'income', amountCents: 12.5, accountId: bank.id }),
    ).rejects.toThrow();
    await expect(
      ledger.createTransaction({ type: 'transfer', amountCents: 100, accountId: bank.id }),
    ).rejects.toThrow();
    await expect(
      ledger.createTransaction({
        type: 'transfer',
        amountCents: 100,
        accountId: bank.id,
        toAccountId: bank.id,
      }),
    ).rejects.toThrow();
    await expect(
      ledger.createTransaction({
        type: 'expense',
        amountCents: 100,
        feeCents: 10,
        accountId: bank.id,
      }),
    ).rejects.toThrow();

    expect((await accounts.getAccountById(bank.id))!.currentBalanceCents).toBe(5_000);
  });
});
