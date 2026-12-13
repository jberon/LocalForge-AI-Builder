import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("../../db", () => ({ db: null }));
vi.mock("../../lib/logger", () => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), request: vi.fn() };
  return { default: log, logger: log };
});
vi.mock("../../lib/lazy-service", () => ({
  lazyService: (fn: () => any) => fn(),
}));

import { templateGalleryService } from "../template-gallery.service";

describe("TemplateGalleryService", () => {
  const service = templateGalleryService;

  describe("getTemplates", () => {
    it("should return an array of templates", () => {
      const templates = service.getTemplates();
      expect(Array.isArray(templates)).toBe(true);
      expect(templates.length).toBeGreaterThan(0);
    });

    it("should have required fields on each template", () => {
      const templates = service.getTemplates();
      for (const t of templates) {
        expect(t.id).toBeDefined();
        expect(t.name).toBeDefined();
        expect(t.category).toBeDefined();
        expect(t.description).toBeDefined();
        expect(t.tags).toBeDefined();
        expect(Array.isArray(t.tags)).toBe(true);
        expect(t.promptStarter).toBeDefined();
        expect(["simple", "medium", "complex"]).toContain(t.complexity);
        expect(t.features).toBeDefined();
      }
    });
  });

  describe("getTemplatesByCategory", () => {
    it("should return templates for a known category", () => {
      const templates = service.getTemplates();
      const category = templates[0].category;
      const filtered = service.getTemplatesByCategory(category);
      expect(filtered.length).toBeGreaterThan(0);
      for (const t of filtered) {
        expect(t.category.toLowerCase()).toBe(category.toLowerCase());
      }
    });

    it("should return empty array for unknown category", () => {
      const result = service.getTemplatesByCategory("nonexistent-category");
      expect(result).toEqual([]);
    });

    it("should be case-insensitive", () => {
      const templates = service.getTemplates();
      const category = templates[0].category;
      const a = service.getTemplatesByCategory(category.toUpperCase());
      const b = service.getTemplatesByCategory(category.toLowerCase());
      expect(a.length).toBe(b.length);
    });
  });

  describe("getTemplate", () => {
    it("should return a template by id", () => {
      const templates = service.getTemplates();
      const first = templates[0];
      const result = service.getTemplate(first.id);
      expect(result).toBeDefined();
      expect(result!.id).toBe(first.id);
    });

    it("should return undefined for unknown id", () => {
      const result = service.getTemplate("nonexistent-id");
      expect(result).toBeUndefined();
    });
  });

  describe("getCategories", () => {
    it("should return unique categories", () => {
      const categories = service.getCategories();
      expect(categories.length).toBeGreaterThan(0);
      const unique = new Set(categories);
      expect(unique.size).toBe(categories.length);
    });
  });

  describe("searchTemplates", () => {
    it("should return all templates for empty query", () => {
      const all = service.getTemplates();
      const result = service.searchTemplates("");
      expect(result.length).toBe(all.length);
    });

    it("should return all templates for whitespace query", () => {
      const all = service.getTemplates();
      const result = service.searchTemplates("   ");
      expect(result.length).toBe(all.length);
    });

    it("should search by name", () => {
      const templates = service.getTemplates();
      const name = templates[0].name;
      const result = service.searchTemplates(name);
      expect(result.length).toBeGreaterThan(0);
      expect(result.some(t => t.name === name)).toBe(true);
    });

    it("should search by tag", () => {
      const templates = service.getTemplates();
      const tag = templates[0].tags[0];
      const result = service.searchTemplates(tag);
      expect(result.length).toBeGreaterThan(0);
    });

    it("should search by category", () => {
      const templates = service.getTemplates();
      const category = templates[0].category;
      const result = service.searchTemplates(category);
      expect(result.length).toBeGreaterThan(0);
    });

    it("should return empty for unmatched query", () => {
      const result = service.searchTemplates("zzzznonexistentzzz");
      expect(result).toEqual([]);
    });
  });

  describe("destroy", () => {
    it("should not throw on destroy", () => {
      expect(() => service.destroy()).not.toThrow();
    });
  });
});
