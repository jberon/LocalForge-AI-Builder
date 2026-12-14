import { describe, it, expect } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";

import { insertProjectDbSchema, projects, visitorSettings } from "../schema/projects";

describe("per-visitor project ownership", () => {
  it("gives every project an owner, defaulting to the operator, with an index for owner lookups", () => {
    const config = getTableConfig(projects);
    const owner = config.columns.find((column) => column.name === "owner_id");

    expect(owner?.notNull).toBe(true);
    expect(owner?.default).toBe("owner");
    expect(config.indexes.map((idx) => idx.config.name)).toContain("idx_projects_owner");
  });

  it("drops an owner sent by a client, so only the server decides who owns a project", () => {
    const parsed = insertProjectDbSchema.parse({ name: "Demo", ownerId: "another-visitor" });

    expect(parsed).not.toHaveProperty("ownerId");
  });

  it("keeps each visitor's settings in one row keyed by visitor id", () => {
    const config = getTableConfig(visitorSettings);

    expect(config.columns.map((column) => column.name).sort()).toEqual([
      "encrypted_settings",
      "updated_at",
      "visitor_id",
    ]);
    expect(config.columns.find((column) => column.name === "visitor_id")?.primary).toBe(true);
  });
});
