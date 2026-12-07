import { getLastInsertRowId, runInTransaction } from './tx';
import type {
  Category,
  CategoryType,
  CreateCategoryInput,
  SqlDatabase,
  UpdateCategoryInput,
} from './types';

interface CategoryRow {
  id: number;
  parent_id: number | null;
  name: string;
  type: CategoryType;
  icon: string | null;
  color: string | null;
  sort_order: number;
}

function mapCategoryRow(row: CategoryRow): Category {
  return {
    id: row.id,
    parentId: row.parent_id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
    sortOrder: row.sort_order,
  };
}

export class CategoryRepository {
  constructor(private readonly db: SqlDatabase) {}

  async listCategories(options: { type?: CategoryType; includeSubcategories?: boolean } = {}): Promise<
    Category[]
  > {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (options.type) {
      clauses.push('type = ?');
      params.push(options.type);
    }
    if (options.includeSubcategories === false) {
      clauses.push('parent_id IS NULL');
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.db.getAllAsync<CategoryRow>(
      `SELECT id, parent_id, name, type, icon, color, sort_order
       FROM categories
       ${where}
       ORDER BY sort_order ASC, id ASC;`,
      params,
    );
    return rows.map(mapCategoryRow);
  }

  async getCategoryById(id: number): Promise<Category | null> {
    const row = await this.db.getFirstAsync<CategoryRow>(
      'SELECT id, parent_id, name, type, icon, color, sort_order FROM categories WHERE id = ?;',
      [id],
    );
    return row ? mapCategoryRow(row) : null;
  }

  async createCategory(input: CreateCategoryInput): Promise<Category> {
    const name = input.name.trim();
    if (!name) {
      throw new Error('Category name is required');
    }
    if (input.type !== 'income' && input.type !== 'expense') {
      throw new Error(`Invalid category type: ${String(input.type)}`);
    }

    return runInTransaction(this.db, async () => {
      if (input.parentId != null) {
        const parent = await this.getCategoryById(input.parentId);
        if (!parent) {
          throw new Error(`Parent category ${input.parentId} does not exist`);
        }
        if (parent.type !== input.type) {
          throw new Error('Sub-category type must match parent category type');
        }
      }

      const maxRow = await this.db.getFirstAsync<{ max_sort: number | null }>(
        'SELECT MAX(sort_order) AS max_sort FROM categories WHERE type = ?;',
        [input.type],
      );
      const nextOrder = (maxRow?.max_sort ?? -1) + 1;

      const inserted = await this.db.runAsync(
        `INSERT INTO categories (parent_id, name, type, icon, color, sort_order)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [
          input.parentId ?? null,
          name,
          input.type,
          input.icon ?? 'other',
          input.color ?? null,
          nextOrder,
        ],
      );

      const created = await this.getCategoryById(getLastInsertRowId(inserted));
      if (!created) {
        throw new Error('Failed to load newly created category');
      }
      return created;
    });
  }

  async updateCategory(id: number, patch: UpdateCategoryInput): Promise<Category> {
    return runInTransaction(this.db, async () => {
      const existing = await this.getCategoryById(id);
      if (!existing) {
        throw new Error(`Category ${id} not found`);
      }

      const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
      if (!nextName) {
        throw new Error('Category name is required');
      }

      const nextParentId = patch.parentId !== undefined ? patch.parentId : existing.parentId;
      if (nextParentId !== null) {
        if (nextParentId === id) {
          throw new Error('Category cannot be its own parent');
        }
        const parent = await this.getCategoryById(nextParentId);
        if (!parent) {
          throw new Error(`Parent category ${nextParentId} does not exist`);
        }
        if (parent.type !== existing.type) {
          throw new Error('Sub-category type must match parent category type');
        }
      }

      const nextIcon = patch.icon !== undefined ? patch.icon : existing.icon;
      const nextColor = patch.color !== undefined ? patch.color : existing.color;

      await this.db.runAsync(
        `UPDATE categories
         SET parent_id = ?, name = ?, icon = ?, color = ?
         WHERE id = ?;`,
        [nextParentId, nextName, nextIcon, nextColor, id],
      );

      const updated = await this.getCategoryById(id);
      if (!updated) {
        throw new Error(`Failed to load updated category ${id}`);
      }
      return updated;
    });
  }

  async deleteCategory(id: number): Promise<void> {
    await runInTransaction(this.db, async () => {
      const result = await this.db.runAsync('DELETE FROM categories WHERE id = ?;', [id]);
      if (Number(result.changes) === 0) {
        throw new Error(`Category ${id} not found`);
      }
    });
  }

  async reorderCategories(orderedIds: number[]): Promise<void> {
    await runInTransaction(this.db, async () => {
      for (const [index, categoryId] of orderedIds.entries()) {
        await this.db.runAsync('UPDATE categories SET sort_order = ? WHERE id = ?;', [
          index,
          categoryId,
        ]);
      }
    });
  }
}
