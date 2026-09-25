import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const fakeDb = vi.hoisted(() => ({ delete: vi.fn() }));
vi.mock("../db", () => ({ db: fakeDb }));
vi.mock("../lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
import { DatabaseStorage } from "../storage";

describe("database version deletion (disposable query boundary)", () => {
  it("executes a single project-and-version-scoped deletion", async () => {
    const dialect = new PgDialect();
    fakeDb.delete.mockImplementation(() => ({
      where: (condition: any) => {
        const query = dialect.sqlToQuery(condition);
        expect(query.sql).toContain("project_id");
        expect(query.sql).toContain("id");
        expect(query.params).toEqual(["v1", "p1"]);
        return { returning: async () => [{ id: "v1" }] };
      },
    }));
    expect(await new DatabaseStorage().deleteVersion("p1", "v1")).toBe(true);
    expect(fakeDb.delete).toHaveBeenCalledTimes(1);
  });
});