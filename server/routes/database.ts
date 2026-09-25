import { getErrorMessage } from "../lib/errors";
import { Router } from "express";
import { db as dbInstance } from "../db";
import { sql } from "drizzle-orm";
import logger from "../lib/logger";
import { asyncHandler } from "../lib/async-handler";

function getDb() {
  if (!dbInstance) {
    throw new Error("Database not initialized");
  }
  return dbInstance;
}

const router = Router();

const MAX_PAGE_SIZE = 1000;
const MAX_OFFSET = 100000;

function pageInteger(value: unknown, fallback: number, min: number, max: number): number | null {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= min && number <= max ? number : null;
}

// Tokenize rather than looking for substrings: keywords inside SQL string literals or
// quoted identifiers are not SQL operations. Reject constructs this small lexer cannot
// safely classify (comments, dollar strings, and unknown punctuation).
function queryTokens(input: string): string[] | null {
  const tokens: string[] = [];
  for (let i = 0; i < input.length;) {
    const rest = input.slice(i);
    if (/^\s/.test(rest)) { i++; continue; }
    if (rest.startsWith("--") || rest.startsWith("/*") || rest.startsWith("*/") || rest[0] === "$") return null;
    if (rest[0] === "'" || rest[0] === '"') {
      // PostgreSQL E'...' and U&'...' have different escaping rules.
      if (tokens.at(-1) === "E" || tokens.at(-1) === "U" ||
        (tokens.at(-1) === "&" && tokens.at(-2) === "U")) return null;
      const quote = rest[0];
      i++;
      let closed = false;
      while (i < input.length) {
        if (input[i] === quote) {
          if (input[i + 1] === quote) { i += 2; continue; }
          i++;
          closed = true;
          break;
        }
        i++;
      }
      if (!closed) return null;
      tokens.push(quote === "'" ? "<string>" : "<identifier>");
      continue;
    }
    const word = /^(?:[a-zA-Z_][a-zA-Z_0-9]*|[0-9]+)/.exec(rest);
    if (word) { tokens.push(word[0].toUpperCase()); i += word[0].length; continue; }
    if ("(),.*=<>!+-/%;:|&[]".includes(rest[0])) {
      tokens.push(rest[0]);
      i++;
      continue;
    }
    return null;
  }
  return tokens;
}

function safeViewerQuery(query: string): { query: string } | { error: string } {
  const tokens = queryTokens(query);
  if (!tokens || !["SELECT", "WITH"].includes(tokens[0])) {
    return { error: "Only read-only SELECT queries are supported" };
  }
  const semicolon = tokens.indexOf(";");
  if (semicolon >= 0 && (semicolon !== tokens.length - 1 || tokens.lastIndexOf(";") !== semicolon)) {
    return { error: "Only single-statement queries are allowed" };
  }
  const body = semicolon >= 0 ? tokens.slice(0, -1) : tokens;
  if (body.some(token => [
    "INSERT", "UPDATE", "DELETE", "MERGE", "CREATE", "ALTER", "DROP",
    "TRUNCATE", "COPY", "CALL", "DO", "EXECUTE", "SET", "RESET", "LOCK",
    "INTO", "FOR", "FETCH", "EXPLAIN", "ANALYZE", "VACUUM", "SET_CONFIG",
  ].includes(token))) {
    return { error: "Only read-only SELECT queries are supported" };
  }
  if (body.some(token => token === "PG_SLEEP" || token.startsWith("PG_ADVISORY_") ||
    token.startsWith("DBLINK") || token === "GENERATE_SERIES")) {
    return { error: "Query contains potentially expensive operations" };
  }
  // LIMIT and OFFSET expressions are deliberately unsupported. Even with an outer
  // row cap, an unbounded inner OFFSET can consume excessive resources.
  for (let i = 0; i < body.length; i++) {
    if (body[i] === "LIMIT" || body[i] === "OFFSET") {
      const number = pageInteger(body[i + 1], -1, body[i] === "LIMIT" ? 1 : 0,
        body[i] === "LIMIT" ? MAX_PAGE_SIZE : MAX_OFFSET);
      if (number === null || number === -1) return { error: "Invalid LIMIT or OFFSET" };
    }
  }
  if (tokens.includes(":")) return { error: "Query parameters are not supported" };
  // Parenthesized subqueries, CTEs, and UNIONs may each have their own LIMIT;
  // an outer limit is mandatory regardless of any client-supplied limit.
  return { query: `SELECT * FROM (${query.trim().replace(/;\s*$/, "")}) AS viewer_page LIMIT ${MAX_PAGE_SIZE}` };
}

router.get("/tables", asyncHandler(async (req, res) => {
  const result = await getDb().execute(sql`
    SELECT 
      table_name,
      (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = 'public' AND columns.table_name = tables.table_name) as column_count
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  
  res.json({ tables: result.rows });
}));

router.get("/tables/:tableName/schema", asyncHandler(async (req, res) => {
  const { tableName } = req.params;
  
  const columns = await getDb().execute(sql`
    SELECT 
      column_name,
      data_type,
      character_maximum_length,
      is_nullable,
      column_default,
      ordinal_position
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = ${tableName}
    ORDER BY ordinal_position
  `);

  const constraints = await getDb().execute(sql`
    SELECT 
      tc.constraint_name,
      tc.constraint_type,
      kcu.column_name,
      ccu.table_name AS foreign_table_name,
      ccu.column_name AS foreign_column_name
    FROM information_schema.table_constraints tc
    LEFT JOIN information_schema.key_column_usage kcu 
      ON tc.constraint_name = kcu.constraint_name
    LEFT JOIN information_schema.constraint_column_usage ccu 
      ON tc.constraint_name = ccu.constraint_name
    WHERE tc.table_schema = 'public' 
    AND tc.table_name = ${tableName}
  `);

  const indexes = await getDb().execute(sql`
    SELECT 
      indexname,
      indexdef
    FROM pg_indexes 
    WHERE schemaname = 'public' 
    AND tablename = ${tableName}
  `);

  res.json({
    columns: columns.rows,
    constraints: constraints.rows,
    indexes: indexes.rows,
  });
}));

router.get("/tables/:tableName/data", asyncHandler(async (req, res) => {
  const { tableName } = req.params;
  const { limit = "50", offset = "0", orderBy, orderDir = "asc" } = req.query;
  const pageLimit = pageInteger(limit, 50, 1, MAX_PAGE_SIZE);
  const pageOffset = pageInteger(offset, 0, 0, MAX_OFFSET);
  if (pageLimit === null || pageOffset === null) {
    return res.status(400).json({ error: "Invalid limit or offset" });
  }

  const validTableName = (tableName as string).replace(/[^a-zA-Z0-9_]/g, "");
  if (!validTableName || validTableName !== tableName) {
    return res.status(400).json({ error: "Invalid table name" });
  }
  
  let query = `SELECT * FROM "${validTableName}"`;
  
  if (orderBy && typeof orderBy === "string") {
    const validOrderBy = orderBy.replace(/[^a-zA-Z0-9_]/g, "");
    const validDir = orderDir === "desc" ? "DESC" : "ASC";
    query += ` ORDER BY "${validOrderBy}" ${validDir}`;
  }
  
  query += ` LIMIT ${pageLimit} OFFSET ${pageOffset}`;

  const countResult = await getDb().execute(sql.raw(`SELECT COUNT(*) as count FROM "${validTableName}"`));
  const dataResult = await getDb().execute(sql.raw(query));

  res.json({
    data: dataResult.rows,
    total: parseInt(String((countResult.rows[0] as Record<string, unknown>)?.count || 0), 10),
    limit: pageLimit,
    offset: pageOffset,
  });
}));

router.post("/query", asyncHandler(async (req, res) => {
  const query = req.body?.query;
  
  if (!query || typeof query !== "string") {
    return res.status(400).json({ error: "Query is required" });
  }

  if (query.length > 5000) {
    return res.status(400).json({ error: "Query too long (max 5000 characters)" });
  }

  const checked = safeViewerQuery(query);
  if ("error" in checked) {
    return res.status(403).json({ error: checked.error });
  }

  const startTime = Date.now();
  
  try {
    // Drizzle pins tx.execute to the connection that began this transaction.
    // SET LOCAL on a pooled global execute would not protect the subsequent query.
    const result = await getDb().transaction(async (tx) => {
      await tx.execute(sql`SET TRANSACTION READ ONLY`);
      await tx.execute(sql`SET LOCAL statement_timeout = '10s'`);
      return tx.execute(sql.raw(checked.query));
    });
    const duration = Date.now() - startTime;

    // Handle both array and object results from Drizzle
    const rows = Array.isArray(result) ? result : (result.rows || []);

    res.json({
      rows,
      rowCount: rows.length,
      duration,
    });
  } catch (error) {
    logger.error("Query execution failed", { error });
    res.status(400).json({ 
      error: getErrorMessage(error) 
    });
  }
}));

router.get("/stats", asyncHandler(async (req, res) => {
  const tableStats = await getDb().execute(sql`
    SELECT 
      schemaname,
      relname as table_name,
      n_live_tup as row_count,
      n_dead_tup as dead_rows,
      last_vacuum,
      last_autovacuum,
      last_analyze,
      last_autoanalyze
    FROM pg_stat_user_tables
    WHERE schemaname = 'public'
    ORDER BY n_live_tup DESC
  `);

  const dbSize = await getDb().execute(sql`
    SELECT pg_size_pretty(pg_database_size(current_database())) as size
  `);

  const tableCount = await getDb().execute(sql`
    SELECT COUNT(*) as count FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
  `);

  res.json({
    tables: tableStats.rows,
    databaseSize: (dbSize.rows[0] as Record<string, unknown>)?.size || "Unknown",
    tableCount: parseInt(String((tableCount.rows[0] as Record<string, unknown>)?.count || 0), 10),
  });
}));

export default router;
