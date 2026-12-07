import { getLastInsertRowId, runInTransaction } from './tx';
import type { SqlDatabase, Tag, TagWithUsageCount } from './types';

interface TagRow {
  id: number;
  name: string;
  color: string | null;
}

interface TagWithCountRow extends TagRow {
  tx_count: number;
}

export function normalizeTagName(raw: string): string {
  return raw.trim().replace(/^#+/, '').trim();
}

export function mapTagRow(row: TagRow): Tag {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
  };
}

export class TagRepository {
  constructor(private readonly db: SqlDatabase) {}

  async listTags(query?: string): Promise<Tag[]> {
    const clean = query ? normalizeTagName(query) : '';
    if (clean) {
      const rows = await this.db.getAllAsync<TagRow>(
        `SELECT tg.id, tg.name, tg.color
         FROM tags tg
         LEFT JOIN transaction_tags tt ON tt.tag_id = tg.id
         WHERE tg.name LIKE ?
         GROUP BY tg.id
         ORDER BY COUNT(tt.transaction_id) DESC, tg.name COLLATE NOCASE ASC;`,
        [`%${clean}%`],
      );
      return rows.map(mapTagRow);
    }

    const rows = await this.db.getAllAsync<TagRow>(
      `SELECT tg.id, tg.name, tg.color
       FROM tags tg
       LEFT JOIN transaction_tags tt ON tt.tag_id = tg.id
       GROUP BY tg.id
       ORDER BY COUNT(tt.transaction_id) DESC, tg.name COLLATE NOCASE ASC;`,
    );
    return rows.map(mapTagRow);
  }

  async listTagsWithCounts(query?: string): Promise<TagWithUsageCount[]> {
    const clean = query ? normalizeTagName(query) : '';
    const whereClause = clean ? 'WHERE tg.name LIKE ?' : '';
    const params = clean ? [`%${clean}%`] : [];
    const rows = await this.db.getAllAsync<TagWithCountRow>(
      `SELECT tg.id, tg.name, tg.color, COUNT(tt.transaction_id) AS tx_count
       FROM tags tg
       LEFT JOIN transaction_tags tt ON tt.tag_id = tg.id
       ${whereClause}
       GROUP BY tg.id
       ORDER BY tx_count DESC, tg.name COLLATE NOCASE ASC;`,
      params,
    );
    return rows.map((row) => ({
      ...mapTagRow(row),
      transactionCount: row.tx_count ?? 0,
    }));
  }

  async createTag(rawName: string, color: string | null = '#D4A5FF'): Promise<Tag> {
    const name = normalizeTagName(rawName);
    if (!name) {
      throw new Error('Tag name cannot be empty');
    }
    const existing = await this.db.getFirstAsync<TagRow>(
      'SELECT id, name, color FROM tags WHERE name = ? COLLATE NOCASE;',
      [name],
    );
    if (existing) {
      throw new Error(`Tag "#${existing.name}" already exists`);
    }
    const res = await this.db.runAsync('INSERT INTO tags (name, color) VALUES (?, ?);', [
      name,
      color,
    ]);
    return {
      id: getLastInsertRowId(res),
      name,
      color,
    };
  }

  async updateTag(id: number, updates: { name?: string; color?: string | null }): Promise<Tag> {
    const existing = await this.db.getFirstAsync<TagRow>(
      'SELECT id, name, color FROM tags WHERE id = ?;',
      [id],
    );
    if (!existing) {
      throw new Error(`Tag ${id} not found`);
    }
    const nextName =
      updates.name !== undefined ? normalizeTagName(updates.name) : existing.name;
    if (!nextName) {
      throw new Error('Tag name cannot be empty');
    }
    const duplicate = await this.db.getFirstAsync<TagRow>(
      'SELECT id, name, color FROM tags WHERE name = ? COLLATE NOCASE AND id != ?;',
      [nextName, id],
    );
    if (duplicate) {
      throw new Error(`Tag "#${duplicate.name}" already exists`);
    }
    const nextColor = updates.color !== undefined ? updates.color : existing.color;
    await this.db.runAsync('UPDATE tags SET name = ?, color = ? WHERE id = ?;', [
      nextName,
      nextColor,
      id,
    ]);
    return {
      id,
      name: nextName,
      color: nextColor,
    };
  }

  async deleteTag(id: number): Promise<void> {
    await this.db.runAsync('DELETE FROM tags WHERE id = ?;', [id]);
  }

  async getTransactionTags(transactionId: number): Promise<Tag[]> {
    const rows = await this.db.getAllAsync<TagRow>(
      `SELECT tg.id, tg.name, tg.color
       FROM transaction_tags tt
       JOIN tags tg ON tg.id = tt.tag_id
       WHERE tt.transaction_id = ?
       ORDER BY tg.name COLLATE NOCASE ASC;`,
      [transactionId],
    );
    return rows.map(mapTagRow);
  }

  async resolveOrCreateTags(tagNames: string[]): Promise<Tag[]> {
    return runInTransaction(this.db, () => this.resolveOrCreateTagsInCurrentTx(tagNames));
  }

  async resolveOrCreateTagsInCurrentTx(tagNames: string[]): Promise<Tag[]> {
    const uniqueNames: string[] = [];
    const seenLower = new Set<string>();
    for (const raw of tagNames) {
      const normalized = normalizeTagName(raw);
      if (!normalized) continue;
      const lower = normalized.toLowerCase();
      if (!seenLower.has(lower)) {
        seenLower.add(lower);
        uniqueNames.push(normalized);
      }
    }

    const resolved: Tag[] = [];
    for (const name of uniqueNames) {
      let existing = await this.db.getFirstAsync<TagRow>(
        'SELECT id, name, color FROM tags WHERE name = ? COLLATE NOCASE;',
        [name],
      );
      if (!existing) {
        const inserted = await this.db.runAsync(
          'INSERT INTO tags (name, color) VALUES (?, ?);',
          [name, '#D4A5FF'],
        );
        existing = {
          id: getLastInsertRowId(inserted),
          name,
          color: '#D4A5FF',
        };
      }
      resolved.push(mapTagRow(existing));
    }
    return resolved;
  }

  async setTransactionTagsInCurrentTx(
    transactionId: number,
    tagNames: string[],
  ): Promise<Tag[]> {
    await this.db.runAsync('DELETE FROM transaction_tags WHERE transaction_id = ?;', [
      transactionId,
    ]);
    const tags = await this.resolveOrCreateTagsInCurrentTx(tagNames);
    for (const tag of tags) {
      await this.db.runAsync(
        'INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id) VALUES (?, ?);',
        [transactionId, tag.id],
      );
    }
    return tags;
  }
}
