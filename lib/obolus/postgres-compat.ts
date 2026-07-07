import { Pool, type QueryResultRow } from "pg";

type JsonRecord = Record<string, unknown>;
type DbResult<T = unknown> = { data: T | null; error: null | { message: string } };
type Filter =
  | { kind: "eq"; column: string; value: unknown }
  | { kind: "ilike"; column: string; value: string }
  | { kind: "in"; column: string; values: readonly unknown[] };

type Order = { column: string; ascending: boolean };
type Operation = "select" | "insert" | "update" | "upsert" | "delete";

const TABLES = new Set([
  "access_payments",
  "creator_profiles",
  "creator_withdrawals",
  "payment_events",
  "query_plan_decisions",
  "query_runs",
  "query_syntheses",
  "source_chunks",
  "source_contribution_weights",
  "sources",
  "withdrawals",
]);

let pool: Pool | null = null;

function getPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required when OBOLUS_DB_DRIVER=postgres.");
  }

  pool ??= new Pool({
    connectionString,
    ssl:
      process.env.PGSSLMODE === "require"
        ? { rejectUnauthorized: false }
        : undefined,
  });
  return pool;
}

function ident(value: string) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(value)) {
    throw new Error(`Unsafe SQL identifier: ${value}`);
  }
  return `"${value}"`;
}

function tableIdent(table: string) {
  if (!TABLES.has(table)) throw new Error(`Unsupported table: ${table}`);
  return ident(table);
}

function splitSelect(select: string) {
  const fields: string[] = [];
  let depth = 0;
  let current = "";

  for (const char of select) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      fields.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }

  if (current.trim()) fields.push(current.trim());
  return fields;
}

const JSONB_COLUMNS = new Set(["claims", "embedding", "raw"]);

function normalizeValue(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(normalizeValue);
  if (value && typeof value === "object") return JSON.stringify(value);
  return value;
}

function normalizeColumnValue(column: string, value: unknown): unknown {
  if (JSONB_COLUMNS.has(column) && value !== null && value !== undefined) {
    return JSON.stringify(value);
  }
  return normalizeValue(value);
}

function normalizeRow<T extends JsonRecord>(row: T): T {
  const normalized = { ...row };
  for (const [key, value] of Object.entries(normalized)) {
    if (typeof value === "bigint") {
      normalized[key as keyof T] = value.toString() as T[keyof T];
    } else if (value instanceof Date) {
      normalized[key as keyof T] = value.toISOString() as T[keyof T];
    }
  }
  return normalized;
}

function dbError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return { data: null, error: { message } };
}

function selectedColumns(table: string, selectText: string | null) {
  if (!selectText || selectText === "*") return `${tableIdent(table)}.*`;

  const parts = splitSelect(selectText);
  const columns: string[] = [];
  for (const part of parts) {
    if (part === "*") {
      columns.push(`${tableIdent(table)}.*`);
      continue;
    }

    if (part === "sources!inner(title)") {
      columns.push(`json_build_object('title', ${ident("sources")}.${ident("title")}) as ${ident("sources")}`);
      continue;
    }

    columns.push(`${tableIdent(table)}.${ident(part)}`);
  }
  return columns.join(", ");
}

function needsSourcesJoin(table: string, selectText: string | null) {
  return table === "source_contribution_weights" && selectText?.includes("sources!inner(title)");
}

class PgQueryBuilder<T = unknown> implements PromiseLike<DbResult<T>> {
  private operation: Operation = "select";
  private selectText: string | null = "*";
  private returning: string | null = null;
  private filters: Filter[] = [];
  private orders: Order[] = [];
  private limitCount: number | null = null;
  private singleMode: "single" | "maybeSingle" | null = null;
  private payload: JsonRecord | JsonRecord[] | null = null;
  private conflictColumns: string[] = [];

  constructor(private readonly table: string) {}

  select(columns = "*") {
    if (["insert", "update", "upsert"].includes(this.operation)) {
      this.returning = columns;
    } else {
      this.operation = "select";
      this.selectText = columns;
    }
    return this;
  }

  insert(payload: JsonRecord | JsonRecord[]) {
    this.operation = "insert";
    this.payload = payload;
    return this;
  }

  update(payload: JsonRecord) {
    this.operation = "update";
    this.payload = payload;
    return this;
  }

  upsert(payload: JsonRecord | JsonRecord[], options: { onConflict?: string } = {}) {
    this.operation = "upsert";
    this.payload = payload;
    this.conflictColumns = (options.onConflict ?? "")
      .split(",")
      .map((column) => column.trim())
      .filter(Boolean);
    return this;
  }

  delete() {
    this.operation = "delete";
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ kind: "eq", column, value });
    return this;
  }

  ilike(column: string, value: string) {
    this.filters.push({ kind: "ilike", column, value });
    return this;
  }

  in(column: string, values: readonly unknown[]) {
    this.filters.push({ kind: "in", column, values });
    return this;
  }

  order(column: string, options: { ascending?: boolean } = {}) {
    this.orders.push({ column, ascending: options.ascending ?? true });
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  single() {
    this.singleMode = "single";
    this.limitCount ??= 1;
    return this.execute();
  }

  maybeSingle() {
    this.singleMode = "maybeSingle";
    this.limitCount ??= 1;
    return this.execute();
  }

  then<TResult1 = DbResult<T>, TResult2 = never>(
    onfulfilled?: ((value: DbResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private buildWhere(values: unknown[]) {
    if (this.filters.length === 0) return "";

    const clauses = this.filters.map((filter) => {
      const column = `${tableIdent(this.table)}.${ident(filter.column)}`;
      if (filter.kind === "eq") {
        values.push(normalizeValue(filter.value));
        return `${column} = $${values.length}`;
      }
      if (filter.kind === "ilike") {
        values.push(filter.value);
        return `${column} ILIKE $${values.length}`;
      }

      values.push(filter.values.map(normalizeValue));
      return `${column} = ANY($${values.length})`;
    });

    return ` where ${clauses.join(" and ")}`;
  }

  private buildOrderLimit() {
    const order = this.orders.length
      ? ` order by ${this.orders
          .map((item) => `${tableIdent(this.table)}.${ident(item.column)} ${item.ascending ? "asc" : "desc"}`)
          .join(", ")}`
      : "";
    const limit = this.limitCount === null ? "" : ` limit ${Math.max(0, this.limitCount)}`;
    return `${order}${limit}`;
  }

  private async executeSelect() {
    const values: unknown[] = [];
    const join = needsSourcesJoin(this.table, this.selectText)
      ? ` join ${ident("sources")} on ${ident("sources")}.${ident("source_id")} = ${tableIdent(this.table)}.${ident("source_id")}`
      : "";
    const sql = `select ${selectedColumns(this.table, this.selectText)} from ${tableIdent(this.table)}${join}${this.buildWhere(values)}${this.buildOrderLimit()}`;
    const result = await getPool().query(sql, values);
    return this.formatRows(result.rows);
  }

  private payloadRows() {
    const rows = Array.isArray(this.payload) ? this.payload : this.payload ? [this.payload] : [];
    if (rows.length === 0) throw new Error(`${this.operation} requires at least one row.`);
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    if (columns.length === 0) throw new Error(`${this.operation} requires at least one column.`);
    return { rows, columns };
  }

  private async executeInsert(upsert = false) {
    const { rows, columns } = this.payloadRows();
    const values: unknown[] = [];
    const rowSql = rows.map((row) => {
      const placeholders = columns.map((column) => {
        values.push(normalizeColumnValue(column, row[column] ?? null));
        return `$${values.length}`;
      });
      return `(${placeholders.join(", ")})`;
    });
    const columnSql = columns.map(ident).join(", ");
    const returning = this.returning ? ` returning ${selectedColumns(this.table, this.returning)}` : "";
    let conflict = "";

    if (upsert) {
      if (this.conflictColumns.length === 0) {
        throw new Error("upsert requires onConflict columns for the Postgres adapter.");
      }
      const updateColumns = columns.filter((column) => !this.conflictColumns.includes(column));
      const conflictTarget = this.conflictColumns.map(ident).join(", ");
      conflict = updateColumns.length
        ? ` on conflict (${conflictTarget}) do update set ${updateColumns
            .map((column) => `${ident(column)} = excluded.${ident(column)}`)
            .join(", ")}`
        : ` on conflict (${conflictTarget}) do nothing`;
    }

    const sql = `insert into ${tableIdent(this.table)} (${columnSql}) values ${rowSql.join(", ")}${conflict}${returning}`;
    const result = await getPool().query(sql, values);
    return this.returning ? this.formatRows(result.rows) : { data: null, error: null };
  }

  private async executeUpdate() {
    const row = Array.isArray(this.payload) ? this.payload[0] : this.payload;
    if (!row) throw new Error("update requires a payload.");
    const values: unknown[] = [];
    const setSql = Object.entries(row).map(([column, value]) => {
      values.push(normalizeColumnValue(column, value));
      return `${ident(column)} = $${values.length}`;
    });
    const returning = this.returning ? ` returning ${selectedColumns(this.table, this.returning)}` : "";
    const sql = `update ${tableIdent(this.table)} set ${setSql.join(", ")}${this.buildWhere(values)}${returning}`;
    const result = await getPool().query(sql, values);
    return this.returning ? this.formatRows(result.rows) : { data: null, error: null };
  }

  private async executeDelete() {
    const values: unknown[] = [];
    const sql = `delete from ${tableIdent(this.table)}${this.buildWhere(values)}`;
    await getPool().query(sql, values);
    return { data: null, error: null };
  }

  private formatRows(rows: QueryResultRow[]): DbResult<T> {
    const normalized = rows.map((row) => normalizeRow(row as JsonRecord));
    if (this.singleMode === "single") {
      if (normalized.length !== 1) {
        return { data: null, error: { message: `Expected exactly one row, found ${normalized.length}.` } };
      }
      return { data: normalized[0] as T, error: null };
    }
    if (this.singleMode === "maybeSingle") {
      if (normalized.length > 1) {
        return { data: null, error: { message: `Expected at most one row, found ${normalized.length}.` } };
      }
      return { data: (normalized[0] ?? null) as T, error: null };
    }
    return { data: normalized as T, error: null };
  }

  private async execute(): Promise<DbResult<T>> {
    try {
      if (this.operation === "select") return await this.executeSelect();
      if (this.operation === "insert") return await this.executeInsert(false);
      if (this.operation === "upsert") return await this.executeInsert(true);
      if (this.operation === "update") return await this.executeUpdate();
      if (this.operation === "delete") return await this.executeDelete();
      throw new Error(`Unsupported operation ${this.operation}`);
    } catch (error) {
      return dbError(error) as DbResult<T>;
    }
  }
}

export class PgCompatClient {
  from<T = unknown>(table: string) {
    return new PgQueryBuilder<T>(table);
  }

  async rpc<T = unknown>(name: string, args: JsonRecord): Promise<DbResult<T>> {
    try {
      if (name !== "discover_sources") throw new Error(`Unsupported RPC: ${name}`);
      const result = await getPool().query(
        "select * from public.discover_sources($1, $2)",
        [args.query_text, args.result_limit ?? 5],
      );
      return { data: result.rows.map((row) => normalizeRow(row as JsonRecord)) as T, error: null };
    } catch (error) {
      return dbError(error) as DbResult<T>;
    }
  }
}

export function shouldUsePostgres() {
  return (
    process.env.OBOLUS_DB_DRIVER === "postgres" ||
    (!!process.env.DATABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_URL)
  );
}

export function createPostgresCompatClient() {
  return new PgCompatClient();
}
