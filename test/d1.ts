import { DatabaseSync, type StatementSync } from "node:sqlite";

class Prepared {
  constructor(
    private readonly sqlite: DatabaseSync,
    private readonly sql: string,
    private readonly params: unknown[] = [],
  ) {}

  bind(...values: unknown[]): Prepared {
    return new Prepared(
      this.sqlite,
      this.sql,
      values.map((value) => (value === undefined ? null : value)),
    );
  }

  private statement(): StatementSync {
    return this.sqlite.prepare(this.sql);
  }

  async all(): Promise<{ success: true; results: Record<string, unknown>[]; meta: Record<string, unknown> }> {
    const results = this.statement().all(...this.params).map((row) => ({ ...row }));
    return { success: true, results, meta: {} };
  }

  async run(): Promise<{ success: true; results: []; meta: Record<string, unknown> }> {
    const info = this.statement().run(...this.params);
    return {
      success: true,
      results: [],
      meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid), duration: 0 },
    };
  }

  async raw(): Promise<unknown[][]> {
    const statement = this.statement();
    const names = statement.columns().map((column) => column.name);
    return statement.all(...this.params).map((row) => names.map((name) => row[name]));
  }

  async first(colName?: string): Promise<unknown> {
    const row = this.statement().get(...this.params);
    if (!row) return null;
    if (colName) return row[colName] ?? null;
    return { ...row };
  }

  /** Execute like D1 batch items: writes via run(), reads via all(). */
  async executeForBatch(): Promise<{ success: true; results: Record<string, unknown>[]; meta: Record<string, unknown> }> {
    const trimmed = this.sql.trim().toLowerCase();
    if (trimmed.startsWith("select") || trimmed.startsWith("with")) return this.all();
    const ran = await this.run();
    return { success: true, results: [], meta: ran.meta };
  }
}

class Shim {
  constructor(private readonly sqlite: DatabaseSync) {}

  prepare(query: string): Prepared {
    return new Prepared(this.sqlite, query);
  }

  async batch(statements: Prepared[]): Promise<{ success: true; results: Record<string, unknown>[]; meta: Record<string, unknown> }[]> {
    this.sqlite.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.executeForBatch());
      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }

  async exec(query: string): Promise<{ count: number; duration: number }> {
    this.sqlite.exec(query);
    return { count: 0, duration: 0 };
  }

  withSession(): this {
    return this;
  }

  async dump(): Promise<ArrayBuffer> {
    return new ArrayBuffer(0);
  }
}

export function createD1(sqlite: DatabaseSync): D1Database {
  return new Shim(sqlite) as unknown as D1Database;
}
