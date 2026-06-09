import { EventEmitter } from "events";
import logger from "./logger";
import { serviceRegistry, type Destroyable } from "./service-registry";

interface GenerationEvent {
  "generation:started": { generationId: string; projectId: string };
  "generation:completed": { projectId: string; code: string; duration?: number; generationId?: string };
  "generation:failed": { projectId: string; error: string; generationId?: string };
}

interface ProjectEvent {
  "project:created": { projectId: string; name: string };
  "project:updated": { projectId: string; changes: Record<string, unknown> };
  "project:deleted": { projectId: string };
  "project:published": { projectId: string; url: string };
  "project:unpublished": { projectId: string };
}

interface AgentEvent {
  "agent:started": { agentId: string; task: string };
  "agent:completed": { agentId: string; result: unknown };
  "agent:failed": { agentId: string; error: string };
  "agent:progress": { agentId: string; progress: number; message: string };
}

interface ErrorEvent {
  "error:detected": { projectId: string; error: string; code?: string; category?: string; errorId?: string; message?: string; stack?: string };
  "error:fixed": { errorId: string; fix: string };
  "autofix:completed": { projectId: string; errorsFound: number; errorsFixed: number; success: boolean; fixType: "local" | "llm"; strategies: string[]; errorCategories?: string[]; durationMs?: number | null; attempts?: number; filePath?: string; modelUsed?: string; source?: string };
  "autofix:e2e": { projectId: string; iteration: number; failureSummary: string };
}

interface ContextEvent {
  "context:updated": { contextSize: number; tokens: number };
  "context:pruned": { removedTokens: number; reason: string };
}

interface FeedbackEvent {
  "feedback:received": { projectId: string; type: string; code?: string; feedbackId?: string; content?: string };
}

interface ModelEvent {
  "model:selected": { modelId: string; reason: string };
  "model:switched": { fromModelId: string; toModelId: string; reason: string };
}

interface HealthEvent {
  "health:warning": { service: string; message: string };
  "health:critical": { service: string; message: string };
}

interface E2ETestEvent {
  "e2e:started": { projectId: string; suiteId: string; testCount: number };
  "e2e:completed": { projectId: string; suiteId: string; passed: number; failed: number; duration: number; iteration: number };
  "e2e:failed": { projectId: string; suiteId: string; error: string };
  "e2e:fix-iteration": { projectId: string; iteration: number; maxIterations: number; failedTests: number };
}

export interface DomainEvents
  extends GenerationEvent,
    ProjectEvent,
    AgentEvent,
    ErrorEvent,
    ContextEvent,
    FeedbackEvent,
    ModelEvent,
    HealthEvent,
    E2ETestEvent {}

type EventHandler<T> = (payload: T) => void | Promise<void>;

export class EventBus implements Destroyable {
  private emitter: EventEmitter;

  constructor() {
    this.emitter = new EventEmitter();
  }

  emit<K extends keyof DomainEvents>(event: K, payload: DomainEvents[K]): void {
    this.emitter.emit(event as string, payload);
  }

  on<K extends keyof DomainEvents>(
    event: K,
    handler: EventHandler<DomainEvents[K]>
  ): () => void {
    this.emitter.on(event as string, handler);
    return () => this.off(event, handler);
  }

  off<K extends keyof DomainEvents>(
    event: K,
    handler: EventHandler<DomainEvents[K]>
  ): void {
    this.emitter.off(event as string, handler);
  }

  once<K extends keyof DomainEvents>(
    event: K,
    handler: EventHandler<DomainEvents[K]>
  ): void {
    this.emitter.once(event as string, handler);
  }

  destroy(): void {
    this.emitter.removeAllListeners();
  }
}

export const eventBus = new EventBus();
serviceRegistry.register("eventBus", eventBus);
