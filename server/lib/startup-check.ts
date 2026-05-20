import pkg from "pg";

const { Client } = pkg;

function logCheck(label: string, status: "ok" | "FAILED", detail?: string) {
  const icon = status === "ok" ? "\u2713" : "\u2717";
  const line = `[startup] ${icon} ${label} ... ${status}`;
  if (status === "ok") {
    console.log(detail ? `${line} (${detail})` : line);
  } else {
    console.error(line);
    if (detail) {
      for (const d of detail.split("\n")) {
        console.error(`  ${d}`);
      }
    }
  }
}

function checkNodeVersion(): boolean {
  const raw = process.version;
  const match = raw.match(/^v(\d+)/);
  const major = match ? parseInt(match[1], 10) : 0;

  if (major < 18) {
    logCheck(
      `Node.js ${raw}`,
      "FAILED",
      `Required: Node.js v18 or higher\nDownload: https://nodejs.org`,
    );
    return false;
  }

  logCheck(`Node.js ${raw}`, "ok");
  return true;
}

async function checkPostgres(): Promise<boolean> {
  const url = process.env.DATABASE_URL;

  if (!url) {
    logCheck(
      "PostgreSQL",
      "FAILED",
      `DATABASE_URL environment variable is not set\nSet it before starting the server:\n  export DATABASE_URL=postgresql://user:password@localhost:5432/localforge`,
    );
    return false;
  }

  let dbName = "unknown";
  try {
    const parsed = new URL(url);
    dbName = parsed.pathname.replace("/", "") || "unknown";
  } catch {
    // URL parsing failure for display name is non-critical; dbName remains "unknown"
  }

  const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });

  try {
    await client.connect();
    await client.query("SELECT 1");
    await client.end();
    logCheck("PostgreSQL", "ok", dbName);
    return true;
  } catch (err: any) {
    const message = err?.message || String(err);
    let fix = "Make sure PostgreSQL is running and DATABASE_URL is correct.";

    if (message.includes("ECONNREFUSED")) {
      fix = "PostgreSQL is not running or not reachable at the configured host/port.\nStart PostgreSQL and try again.";
    } else if (message.includes("password authentication failed")) {
      fix = "The username or password in DATABASE_URL is incorrect.";
    } else if (message.includes("does not exist")) {
      fix = `Database "${dbName}" does not exist. Create it first:\n  createdb ${dbName}`;
    } else if (message.includes("timeout")) {
      fix = "Connection timed out. Check that the database host is reachable.";
    }

    logCheck(
      "PostgreSQL",
      "FAILED",
      `${message}\nFix: ${fix}`,
    );

    try { await client.end(); } catch {
      // Cleanup; connection may already be closed
    }
    return false;
  }
}

export async function runStartupChecks(): Promise<void> {
  console.log("[startup] Checking prerequisites...");

  const nodeOk = checkNodeVersion();
  const pgOk = await checkPostgres();

  if (!nodeOk || !pgOk) {
    console.error("\n[startup] Prerequisites not met. Exiting.");
    process.exit(1);
  }

  console.log("[startup] \u2713 LLM provider ... not checked (configured via Settings)");
  console.log("[startup] All checks passed — starting server\n");
}
