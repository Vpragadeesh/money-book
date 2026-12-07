import { getLastInsertRowId } from './tx';
import type { CreateNoteInput, Note, SqlDatabase, UpdateNoteInput } from './types';

interface NoteRow {
  id: number;
  title: string;
  body: string;
  date_iso: string;
  is_pinned: number;
  created_at: string;
  updated_at: string;
}

function mapNoteRow(row: NoteRow): Note {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    dateIso: row.date_iso,
    isPinned: row.is_pinned === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class NoteRepository {
  constructor(private readonly db: SqlDatabase) {}

  async listNotes(options: {
    startIso?: string;
    endIsoExclusive?: string;
    query?: string;
  } = {}): Promise<Note[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (options.startIso !== undefined) {
      clauses.push('date_iso >= ?');
      params.push(options.startIso);
    }
    if (options.endIsoExclusive !== undefined) {
      clauses.push('date_iso < ?');
      params.push(options.endIsoExclusive);
    }
    if (options.query && options.query.trim()) {
      const q = `%${options.query.trim()}%`;
      clauses.push('(title LIKE ? OR body LIKE ?)');
      params.push(q, q);
    }

    const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await this.db.getAllAsync<NoteRow>(
      `SELECT id, title, body, date_iso, is_pinned, created_at, updated_at
       FROM notes
       ${whereClause}
       ORDER BY is_pinned DESC, date_iso DESC, id DESC;`,
      params,
    );
    return rows.map(mapNoteRow);
  }

  async createNote(input: CreateNoteInput): Promise<Note> {
    const body = input.body.trim();
    if (!body) {
      throw new Error('Note text cannot be empty');
    }
    const title = (input.title ?? '').trim();
    const dateIso = input.dateIso.trim();
    if (!dateIso) {
      throw new Error('dateIso is required');
    }
    const isPinned = input.isPinned ? 1 : 0;
    const now = new Date().toISOString();

    const res = await this.db.runAsync(
      `INSERT INTO notes (title, body, date_iso, is_pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?);`,
      [title, body, dateIso, isPinned, now, now],
    );
    const created = await this.db.getFirstAsync<NoteRow>(
      'SELECT id, title, body, date_iso, is_pinned, created_at, updated_at FROM notes WHERE id = ?;',
      [getLastInsertRowId(res)],
    );
    if (!created) throw new Error('Failed to load created note');
    return mapNoteRow(created);
  }

  async updateNote(id: number, input: UpdateNoteInput): Promise<Note> {
    const existing = await this.db.getFirstAsync<NoteRow>(
      'SELECT id, title, body, date_iso, is_pinned, created_at, updated_at FROM notes WHERE id = ?;',
      [id],
    );
    if (!existing) {
      throw new Error(`Note ${id} not found`);
    }

    const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
    const nextBody = input.body !== undefined ? input.body.trim() : existing.body;
    if (!nextBody) {
      throw new Error('Note text cannot be empty');
    }
    const nextDate = input.dateIso !== undefined ? input.dateIso.trim() : existing.date_iso;
    const nextPinned =
      input.isPinned !== undefined ? (input.isPinned ? 1 : 0) : existing.is_pinned;
    const now = new Date().toISOString();

    await this.db.runAsync(
      `UPDATE notes SET title = ?, body = ?, date_iso = ?, is_pinned = ?, updated_at = ?
       WHERE id = ?;`,
      [nextTitle, nextBody, nextDate, nextPinned, now, id],
    );

    const updated = await this.db.getFirstAsync<NoteRow>(
      'SELECT id, title, body, date_iso, is_pinned, created_at, updated_at FROM notes WHERE id = ?;',
      [id],
    );
    if (!updated) throw new Error(`Note ${id} not found after update`);
    return mapNoteRow(updated);
  }

  async deleteNote(id: number): Promise<void> {
    await this.db.runAsync('DELETE FROM notes WHERE id = ?;', [id]);
  }
}
