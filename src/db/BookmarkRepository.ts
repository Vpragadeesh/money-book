import { LedgerRepository } from './LedgerRepository';
import { getLastInsertRowId, runInTransaction } from './tx';
import type { Bookmark, SqlDatabase, Transaction, TransactionTemplate } from './types';

interface BookmarkRow {
  id: number;
  label: string;
  template_json: string;
  sort_order: number;
}

function mapBookmarkRow(row: BookmarkRow): Bookmark {
  return {
    id: row.id,
    label: row.label,
    template: JSON.parse(row.template_json) as TransactionTemplate,
    sortOrder: row.sort_order,
  };
}

export class BookmarkRepository {
  private readonly ledger: LedgerRepository;

  constructor(private readonly db: SqlDatabase) {
    this.ledger = new LedgerRepository(db);
  }

  async listBookmarks(): Promise<Bookmark[]> {
    const rows = await this.db.getAllAsync<BookmarkRow>(
      `SELECT id, label, template_json, sort_order
       FROM bookmarks
       ORDER BY sort_order ASC, id ASC;`,
    );
    return rows.map(mapBookmarkRow);
  }

  async createBookmark(input: { label: string; template: TransactionTemplate }): Promise<Bookmark> {
    const label = input.label.trim();
    if (!label) {
      throw new Error('Bookmark label is required');
    }

    return runInTransaction(this.db, async () => {
      const maxRow = await this.db.getFirstAsync<{ max_sort: number | null }>(
        'SELECT MAX(sort_order) AS max_sort FROM bookmarks;',
      );
      const nextOrder = (maxRow?.max_sort ?? -1) + 1;

      const inserted = await this.db.runAsync(
        'INSERT INTO bookmarks (label, template_json, sort_order) VALUES (?, ?, ?);',
        [label, JSON.stringify(input.template), nextOrder],
      );
      const row = await this.db.getFirstAsync<BookmarkRow>(
        'SELECT id, label, template_json, sort_order FROM bookmarks WHERE id = ?;',
        [getLastInsertRowId(inserted)],
      );
      if (!row) {
        throw new Error('Failed to load newly created bookmark');
      }
      return mapBookmarkRow(row);
    });
  }

  async deleteBookmark(id: number): Promise<void> {
    await this.db.runAsync('DELETE FROM bookmarks WHERE id = ?;', [id]);
  }

  async quickLogBookmark(
    id: number,
    overrides: { dateIso?: string } = {},
  ): Promise<Transaction> {
    const row = await this.db.getFirstAsync<BookmarkRow>(
      'SELECT id, label, template_json, sort_order FROM bookmarks WHERE id = ?;',
      [id],
    );
    if (!row) {
      throw new Error(`Bookmark ${id} not found`);
    }
    const bookmark = mapBookmarkRow(row);
    return this.ledger.createTransaction({
      type: bookmark.template.type,
      amountCents: bookmark.template.amountCents,
      feeCents: bookmark.template.feeCents ?? 0,
      accountId: bookmark.template.accountId,
      toAccountId: bookmark.template.toAccountId ?? null,
      categoryId: bookmark.template.categoryId ?? null,
      dateIso: overrides.dateIso ?? new Date().toISOString(),
      note: bookmark.template.note ?? bookmark.label,
      memo: bookmark.template.memo ?? null,
      tagNames: bookmark.template.tagNames,
    });
  }
}
