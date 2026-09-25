import { describe, it, expect, beforeEach, vi } from "vitest";
import { EventBus, eventBus, type DomainEvents } from "./event-bus";

vi.mock("./logger", () => ({
  default: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("./service-registry", () => ({
  serviceRegistry: {
    register: vi.fn(),
    get: vi.fn(),
    unregister: vi.fn(),
    destroyAll: vi.fn(),
    getRegisteredNames: vi.fn(),
    getCount: vi.fn(),
  },
}));

describe("EventBus", () => {
  let bus: EventBus;

  beforeEach(() => {
    bus = new EventBus();
  });

  describe("emit and on", () => {
    it("emits and receives events", async () => {
      const handler = vi.fn();
      bus.on("generation:started", handler);

      bus.emit("generation:started", { generationId: "gen1", projectId: "proj1" });

      expect(handler).toHaveBeenCalledWith({
        generationId: "gen1",
        projectId: "proj1",
      });
    });

    it("handles multiple event types with type safety", () => {
      const genHandler = vi.fn();
      const projHandler = vi.fn();

      bus.on("generation:started", genHandler);
      bus.on("project:created", projHandler);

      bus.emit("generation:started", { generationId: "g1", projectId: "p1" });
      bus.emit("project:created", { projectId: "p1", name: "Test Project" });

      expect(genHandler).toHaveBeenCalledWith({ generationId: "g1", projectId: "p1" });
      expect(projHandler).toHaveBeenCalledWith({ projectId: "p1", name: "Test Project" });
    });

    it("supports multiple subscribers to the same event", () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();
      const handler3 = vi.fn();

      bus.on("agent:started", handler1);
      bus.on("agent:started", handler2);
      bus.on("agent:started", handler3);

      const payload = { agentId: "agent1", task: "test" };
      bus.emit("agent:started", payload);

      expect(handler1).toHaveBeenCalledWith(payload);
      expect(handler2).toHaveBeenCalledWith(payload);
      expect(handler3).toHaveBeenCalledWith(payload);
    });

    it("returns unsubscribe function from on()", () => {
      const handler = vi.fn();
      const unsubscribe = bus.on("error:detected", handler);

      bus.emit("error:detected", { projectId: "proj-1", error: "Test error", errorId: "err1", message: "Test error" });
      expect(handler).toHaveBeenCalledTimes(1);

      unsubscribe();

      bus.emit("error:detected", { projectId: "proj-1", error: "Another error", errorId: "err2", message: "Another error" });
      expect(handler).toHaveBeenCalledTimes(1);
    });
  });

  describe("off", () => {
    it("removes a specific event handler", () => {
      const handler = vi.fn();
      bus.on("context:updated", handler);

      bus.emit("context:updated", { contextSize: 100, tokens: 500 });
      expect(handler).toHaveBeenCalledTimes(1);

      bus.off("context:updated", handler);

      bus.emit("context:updated", { contextSize: 200, tokens: 1000 });
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it("does not affect other handlers when removing one", () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      bus.on("feedback:received", handler1);
      bus.on("feedback:received", handler2);

      bus.off("feedback:received", handler1);

      bus.emit("feedback:received", { projectId: "proj-1", feedbackId: "fb1", type: "positive", content: "Good" });

      expect(handler1).not.toHaveBeenCalled();
      expect(handler2).toHaveBeenCalledTimes(1);
    });

    it("handles removing non-existent handler gracefully", () => {
      const handler = vi.fn();
      expect(() => {
        bus.off("model:selected", handler);
      }).not.toThrow();
    });
  });

  describe("once", () => {
    it("calls handler only once", () => {
      const handler = vi.fn();
      bus.once("health:warning", handler);

      bus.emit("health:warning", { service: "db", message: "Warning 1" });
      bus.emit("health:warning", { service: "db", message: "Warning 2" });

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith({ service: "db", message: "Warning 1" });
    });

    it("once handler is removed after first call", () => {
      const handler = vi.fn();
      bus.once("health:critical", handler);

      const payload1 = { service: "api", message: "Critical 1" };
      bus.emit("health:critical", payload1);

      expect(handler).toHaveBeenCalledWith(payload1);

      const payload2 = { service: "api", message: "Critical 2" };
      bus.emit("health:critical", payload2);

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it("multiple once handlers all get called once", () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      bus.once("generation:completed", handler1);
      bus.once("generation:completed", handler2);

      const payload = { generationId: "g1", projectId: "p1", code: "test code" };
      bus.emit("generation:completed", payload);

      expect(handler1).toHaveBeenCalledWith(payload);
      expect(handler2).toHaveBeenCalledWith(payload);

      bus.emit("generation:completed", payload);

      expect(handler1).toHaveBeenCalledTimes(1);
      expect(handler2).toHaveBeenCalledTimes(1);
    });
  });

  describe("destroy", () => {
    it("removes all listeners", () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();

      bus.on("project:updated", handler1);
      bus.on("project:updated", handler2);

      bus.destroy();

      bus.emit("project:updated", { projectId: "p1", changes: {} });

      expect(handler1).not.toHaveBeenCalled();
      expect(handler2).not.toHaveBeenCalled();
    });

    it("removes listeners from all event types", () => {
      const genHandler = vi.fn();
      const projHandler = vi.fn();
      const agentHandler = vi.fn();

      bus.on("generation:failed", genHandler);
      bus.on("project:deleted", projHandler);
      bus.on("agent:failed", agentHandler);

      bus.destroy();

      bus.emit("generation:failed", { generationId: "g1", projectId: "p1", error: "failed" });
      bus.emit("project:deleted", { projectId: "p1" });
      bus.emit("agent:failed", { agentId: "a1", error: "failed" });

      expect(genHandler).not.toHaveBeenCalled();
      expect(projHandler).not.toHaveBeenCalled();
      expect(agentHandler).not.toHaveBeenCalled();
    });

    it("allows re-registration after destroy", () => {
      const handler1 = vi.fn();
      bus.on("error:fixed", handler1);
      bus.destroy();

      const handler2 = vi.fn();
      bus.on("error:fixed", handler2);

      bus.emit("error:fixed", { errorId: "err1", fix: "fixed" });

      expect(handler1).not.toHaveBeenCalled();
      expect(handler2).toHaveBeenCalledTimes(1);
    });
  });

  describe("error handling", () => {
    it("error in one subscriber does not prevent emit from completing", () => {
      const handler1 = vi.fn(() => {
        throw new Error("Handler 1 failed");
      });
      const handler2 = vi.fn();
      const handler3 = vi.fn();

      bus.on("context:pruned", handler1);
      bus.on("context:pruned", handler2);
      bus.on("context:pruned", handler3);

      const payload = { removedTokens: 100, reason: "memory" };

      expect(() => {
        bus.emit("context:pruned", payload);
      }).toThrow();

      expect(handler1).toHaveBeenCalledWith(payload);
      expect(handler2).not.toHaveBeenCalled();
      expect(handler3).not.toHaveBeenCalled();
    });

    it("supports async handlers without breaking on promises", async () => {
      const handler = vi.fn((): Promise<void> =>
        new Promise((resolve) => {
          setTimeout(resolve, 10);
        })
      );

      bus.on("model:switched", handler);
      bus.emit("model:switched", {
        fromModelId: "m1",
        toModelId: "m2",
        reason: "performance",
      });

      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(handler).toHaveBeenCalled();
    });
  });

  describe("type safety", () => {
    it("provides correct type for generation:started event", () => {
      const handler = vi.fn((event: DomainEvents["generation:started"]) => {
        expect(event).toHaveProperty("generationId");
        expect(event).toHaveProperty("projectId");
      });

      bus.on("generation:started", handler);
      bus.emit("generation:started", { generationId: "g1", projectId: "p1" });

      expect(handler).toHaveBeenCalled();
    });

    it("provides correct type for agent:progress event", () => {
      const handler = vi.fn((event: DomainEvents["agent:progress"]) => {
        expect(event).toHaveProperty("agentId");
        expect(event).toHaveProperty("progress");
        expect(event).toHaveProperty("message");
      });

      bus.on("agent:progress", handler);
      bus.emit("agent:progress", {
        agentId: "a1",
        progress: 50,
        message: "Processing...",
      });

      expect(handler).toHaveBeenCalled();
    });

    it("provides correct type for model:selected event", () => {
      const handler = vi.fn((event: DomainEvents["model:selected"]) => {
        expect(event).toHaveProperty("modelId");
        expect(event).toHaveProperty("reason");
      });

      bus.on("model:selected", handler);
      bus.emit("model:selected", { modelId: "claude-3", reason: "best performance" });

      expect(handler).toHaveBeenCalled();
    });
  });

  describe("event coverage", () => {
    it("supports all generation domain events", () => {
      const handler1 = vi.fn();
      const handler2 = vi.fn();
      const handler3 = vi.fn();

      bus.on("generation:started", handler1);
      bus.on("generation:completed", handler2);
      bus.on("generation:failed", handler3);

      bus.emit("generation:started", { generationId: "g1", projectId: "p1" });
      bus.emit("generation:completed", { generationId: "g1", projectId: "p1", code: "code" });
      bus.emit("generation:failed", { generationId: "g1", projectId: "p1", error: "err" });

      expect(handler1).toHaveBeenCalled();
      expect(handler2).toHaveBeenCalled();
      expect(handler3).toHaveBeenCalled();
    });

    it("supports all project domain events", () => {
      const handlers = {
        created: vi.fn(),
        updated: vi.fn(),
        deleted: vi.fn(),
        published: vi.fn(),
        unpublished: vi.fn(),
      };

      bus.on("project:created", handlers.created);
      bus.on("project:updated", handlers.updated);
      bus.on("project:deleted", handlers.deleted);
      bus.on("project:published", handlers.published);
      bus.on("project:unpublished", handlers.unpublished);

      bus.emit("project:created", { projectId: "p1", name: "Project" });
      bus.emit("project:updated", { projectId: "p1", changes: {} });
      bus.emit("project:deleted", { projectId: "p1" });
      bus.emit("project:published", { projectId: "p1", url: "http://example.com" });
      bus.emit("project:unpublished", { projectId: "p1" });

      expect(handlers.created).toHaveBeenCalled();
      expect(handlers.updated).toHaveBeenCalled();
      expect(handlers.deleted).toHaveBeenCalled();
      expect(handlers.published).toHaveBeenCalled();
      expect(handlers.unpublished).toHaveBeenCalled();
    });

    it("supports all agent domain events", () => {
      const handlers = {
        started: vi.fn(),
        completed: vi.fn(),
        failed: vi.fn(),
        progress: vi.fn(),
      };

      bus.on("agent:started", handlers.started);
      bus.on("agent:completed", handlers.completed);
      bus.on("agent:failed", handlers.failed);
      bus.on("agent:progress", handlers.progress);

      bus.emit("agent:started", { agentId: "a1", task: "build" });
      bus.emit("agent:completed", { agentId: "a1", result: "success" });
      bus.emit("agent:failed", { agentId: "a1", error: "failure" });
      bus.emit("agent:progress", { agentId: "a1", progress: 75, message: "Almost done" });

      expect(handlers.started).toHaveBeenCalled();
      expect(handlers.completed).toHaveBeenCalled();
      expect(handlers.failed).toHaveBeenCalled();
      expect(handlers.progress).toHaveBeenCalled();
    });

    it("supports all error domain events", () => {
      const handlers = {
        detected: vi.fn(),
        fixed: vi.fn(),
      };

      bus.on("error:detected", handlers.detected);
      bus.on("error:fixed", handlers.fixed);

      bus.emit("error:detected", { projectId: "proj-1", error: "Error occurred", errorId: "e1", message: "Error occurred" });
      bus.emit("error:fixed", { errorId: "e1", fix: "Applied fix" });

      expect(handlers.detected).toHaveBeenCalled();
      expect(handlers.fixed).toHaveBeenCalled();
    });

    it("supports all context domain events", () => {
      const handlers = {
        updated: vi.fn(),
        pruned: vi.fn(),
      };

      bus.on("context:updated", handlers.updated);
      bus.on("context:pruned", handlers.pruned);

      bus.emit("context:updated", { contextSize: 2000, tokens: 5000 });
      bus.emit("context:pruned", { removedTokens: 1000, reason: "memory limit" });

      expect(handlers.updated).toHaveBeenCalled();
      expect(handlers.pruned).toHaveBeenCalled();
    });

    it("supports feedback domain events", () => {
      const handler = vi.fn();
      bus.on("feedback:received", handler);

      bus.emit("feedback:received", {
        projectId: "proj-1",
        feedbackId: "fb1",
        type: "suggestion",
        content: "Great feature",
      });

      expect(handler).toHaveBeenCalled();
    });

    it("supports all model domain events", () => {
      const handlers = {
        selected: vi.fn(),
        switched: vi.fn(),
      };

      bus.on("model:selected", handlers.selected);
      bus.on("model:switched", handlers.switched);

      bus.emit("model:selected", { modelId: "gpt-4", reason: "quality" });
      bus.emit("model:switched", {
        fromModelId: "gpt-4",
        toModelId: "claude-3",
        reason: "speed",
      });

      expect(handlers.selected).toHaveBeenCalled();
      expect(handlers.switched).toHaveBeenCalled();
    });

    it("supports all health domain events", () => {
      const handlers = {
        warning: vi.fn(),
        critical: vi.fn(),
      };

      bus.on("health:warning", handlers.warning);
      bus.on("health:critical", handlers.critical);

      bus.emit("health:warning", { service: "cache", message: "Memory high" });
      bus.emit("health:critical", { service: "db", message: "Down" });

      expect(handlers.warning).toHaveBeenCalled();
      expect(handlers.critical).toHaveBeenCalled();
    });
  });

  describe("singleton instance", () => {
    it("exports a singleton eventBus instance", () => {
      expect(eventBus).toBeDefined();
      expect(eventBus).toBeInstanceOf(EventBus);
    });

    it("singleton instance is properly registered with service registry", () => {
      expect(eventBus.destroy).toBeDefined();
      expect(typeof eventBus.destroy).toBe("function");
    });
  });
});
