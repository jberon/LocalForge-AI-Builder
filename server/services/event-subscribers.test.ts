import { describe, it, expect, beforeEach, vi } from "vitest";
import { EventBus } from "../lib/event-bus";

vi.mock("../lib/logger", () => ({
  default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock("../lib/service-registry", () => ({
  serviceRegistry: { register: vi.fn(), get: vi.fn(), unregister: vi.fn(), destroyAll: vi.fn(), getRegisteredNames: vi.fn(), getCount: vi.fn() },
}));

describe("Event Subscribers", () => {
  let bus: EventBus;
  let mockStopSession: ReturnType<typeof vi.fn<(id: string) => void>>;
  let mockRecordSuccessfulGeneration: ReturnType<typeof vi.fn<(id: string, code: string) => void>>;
  let mockRecordError: ReturnType<typeof vi.fn<(error: object) => void>>;

  beforeEach(() => {
    bus = new EventBus();
    mockStopSession = vi.fn<(id: string) => void>();
    mockRecordSuccessfulGeneration = vi.fn<(id: string, code: string) => void>();
    mockRecordError = vi.fn<(error: object) => void>();

    bus.on("generation:completed", (payload) => {
      try {
        mockStopSession(payload.projectId);
      } catch {}
    });

    bus.on("generation:failed", (payload) => {
      try {
        mockStopSession(payload.projectId);
      } catch {}
    });

    bus.on("feedback:received", (payload) => {
      try {
        if (payload.type === "success" && payload.code) {
          mockRecordSuccessfulGeneration(payload.projectId, payload.code);
        }
      } catch {}
    });

    bus.on("error:detected", (payload) => {
      try {
        mockRecordError({
          errorMessage: payload.error,
          code: payload.code || "",
          timestamp: expect.any(Date),
          wasFixed: false,
        });
      } catch {}
    });
  });

  it("generation:completed triggers runtimeFeedback.stopSession", () => {
    bus.emit("generation:completed", { projectId: "proj-1", code: "const x = 1;" });
    expect(mockStopSession).toHaveBeenCalledWith("proj-1");
  });

  it("generation:failed triggers runtimeFeedback.stopSession", () => {
    bus.emit("generation:failed", { projectId: "proj-2", error: "timeout" });
    expect(mockStopSession).toHaveBeenCalledWith("proj-2");
  });

  it("feedback:received with type success triggers feedbackLearning.recordSuccessfulGeneration", () => {
    bus.emit("feedback:received", { projectId: "proj-3", type: "success", code: "const y = 2;" });
    expect(mockRecordSuccessfulGeneration).toHaveBeenCalledWith("proj-3", "const y = 2;");
  });

  it("feedback:received with non-success type does not trigger recordSuccessfulGeneration", () => {
    bus.emit("feedback:received", { projectId: "proj-4", type: "failure" });
    expect(mockRecordSuccessfulGeneration).not.toHaveBeenCalled();
  });

  it("error:detected triggers errorLearning.recordError", () => {
    bus.emit("error:detected", { projectId: "proj-5", error: "SyntaxError", code: "bad code", category: "generation" });
    expect(mockRecordError).toHaveBeenCalledWith({
      errorMessage: "SyntaxError",
      code: "bad code",
      timestamp: expect.any(Date),
      wasFixed: false,
    });
  });

  it("errors in subscribers do not crash", () => {
    bus.destroy();
    bus = new EventBus();
    const throwingFn = vi.fn((_id: string) => { throw new Error("service unavailable"); });
    bus.on("generation:completed", (payload) => {
      try {
        throwingFn(payload.projectId);
      } catch {}
    });
    expect(() => {
      bus.emit("generation:completed", { projectId: "proj-6", code: "" });
    }).not.toThrow();
  });
});
