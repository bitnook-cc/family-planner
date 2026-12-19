import type { ShoppingItem, ShoppingItemFields, ShoppingItemPatch } from "../../integrations/shopping";

/**
 * Durable, ordered outbox of shopping writes so the list works with poor or no signal.
 *
 * - Every change is applied optimistically, then queued here and persisted (IndexedDB) before
 *   the UI call resolves, so it survives a reload or the app being killed.
 * - Replay is strictly in order, one operation at a time. Each operation is idempotent on the
 *   server: creates carry a client-generated item id (a duplicate key means "already saved"),
 *   updates patch only the fields that changed (last write wins per field), completion sets an
 *   absolute value, and deleting something already gone is a no-op.
 * - Transient failures (offline, 5xx, timeouts) stop the replay and back off; permanent failures
 *   (validation, permissions) drop that operation so one bad write cannot block the queue.
 */

interface OperationBase {
  opId: string;
  itemId: string;
  queuedAt: string;
}

export type ShoppingOperation =
  | (OperationBase & { kind: "create"; fields: ShoppingItemFields; createdAt: string })
  | (OperationBase & { kind: "update"; patch: ShoppingItemPatch })
  | (OperationBase & { kind: "complete"; completedAt: string | null })
  | (OperationBase & { kind: "delete" });

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type ShoppingOperationInput = DistributiveOmit<ShoppingOperation, "opId" | "queuedAt"> & { opId?: string };

export interface OutboxStorage {
  load: () => Promise<ShoppingOperation[]>;
  save: (operations: ShoppingOperation[]) => Promise<void>;
}

export type FlushResult =
  | { status: "synced"; applied: number; dropped: ShoppingOperation[] }
  | { status: "retry"; applied: number; dropped: ShoppingOperation[]; delayMs: number; error: unknown };

export const OUTBOX_MAX_DELAY_MS = 60_000;
const OUTBOX_BASE_DELAY_MS = 2_000;

/** Exponential backoff: 2s, 4s, 8s … capped at a minute. */
export function outboxRetryDelay(attempt: number) {
  return Math.min(OUTBOX_MAX_DELAY_MS, OUTBOX_BASE_DELAY_MS * 2 ** Math.max(0, attempt - 1));
}

/**
 * Network failures, timeouts, server overload and expired sessions are worth retrying;
 * a Postgres error such as a check violation or a permission denial will fail the same way again.
 */
export function isTransientShoppingError(error: unknown) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (!error || typeof error !== "object") return true;
  const code = (error as { code?: unknown }).code;
  if (typeof code !== "string" || !code) return true;
  return /^(08|40|53|57|58|PGRST3)/.test(code);
}

function sameItem(itemId: string) {
  return (operation: ShoppingOperation) => operation.itemId === itemId;
}

export class ShoppingOutbox {
  private operations: ShoppingOperation[] = [];
  private inFlight: string | null = null;
  private flushing: Promise<FlushResult> | null = null;
  private writes: Promise<void> = Promise.resolve();
  private listeners = new Set<(operations: ShoppingOperation[]) => void>();
  private failures = 0;
  readonly ready: Promise<void>;

  constructor(private readonly storage: OutboxStorage) {
    this.ready = storage.load()
      .then((stored) => {
        // Anything queued before load finished goes after what was already persisted.
        const known = new Set(stored.map((operation) => operation.opId));
        this.operations = [...stored, ...this.operations.filter((operation) => !known.has(operation.opId))];
        this.emit();
      })
      .catch(() => undefined);
  }

  get pending(): readonly ShoppingOperation[] {
    return this.operations;
  }

  get attempts() {
    return this.failures;
  }

  subscribe(listener: (operations: ShoppingOperation[]) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private emit() {
    const snapshot = [...this.operations];
    for (const listener of this.listeners) listener(snapshot);
  }

  private persist() {
    const snapshot = [...this.operations];
    this.writes = this.writes.then(() => this.storage.save(snapshot)).catch(() => undefined);
    this.emit();
    return this.writes;
  }

  /** Index of the latest queued (not yet sending) operation for an item, if it is the item's last one. */
  private lastPendingFor(itemId: string) {
    for (let index = this.operations.length - 1; index >= 0; index -= 1) {
      const operation = this.operations[index];
      if (operation.itemId !== itemId) continue;
      return operation.opId === this.inFlight ? -1 : index;
    }
    return -1;
  }

  /** Queues an operation and resolves once it is durably stored. Re-queuing a known opId is ignored. */
  async enqueue(input: ShoppingOperationInput): Promise<ShoppingOperation> {
    await this.ready;
    const operation = {
      ...input,
      opId: input.opId ?? crypto.randomUUID(),
      queuedAt: new Date().toISOString(),
    } as ShoppingOperation;
    const duplicate = this.operations.find((candidate) => candidate.opId === operation.opId);
    if (duplicate) return duplicate;

    if (operation.kind === "delete") {
      const pendingCreate = this.operations.some((candidate) =>
        candidate.itemId === operation.itemId && candidate.kind === "create" && candidate.opId !== this.inFlight);
      // Nothing about this item needs to reach the server any more (except an op already being sent).
      this.operations = this.operations.filter((candidate) =>
        !sameItem(operation.itemId)(candidate) || candidate.opId === this.inFlight);
      if (!pendingCreate) this.operations.push(operation);
      await this.persist();
      return operation;
    }

    const lastIndex = this.lastPendingFor(operation.itemId);
    const last = lastIndex >= 0 ? this.operations[lastIndex] : null;
    if (operation.kind === "update" && last && (last.kind === "create" || last.kind === "update")) {
      this.operations[lastIndex] = last.kind === "create"
        ? { ...last, fields: { ...last.fields, ...operation.patch } }
        : { ...last, patch: { ...last.patch, ...operation.patch } };
    } else if (operation.kind === "complete" && last?.kind === "complete") {
      this.operations[lastIndex] = { ...last, completedAt: operation.completedAt };
    } else {
      this.operations.push(operation);
    }
    await this.persist();
    return operation;
  }

  /**
   * Replays queued operations in order. Concurrent calls share one replay.
   * Stops at the first transient failure and reports how long to wait before retrying.
   */
  flush(execute: (operation: ShoppingOperation) => Promise<void>): Promise<FlushResult> {
    this.flushing ??= this.replay(execute).finally(() => { this.flushing = null; });
    return this.flushing;
  }

  private async replay(execute: (operation: ShoppingOperation) => Promise<void>): Promise<FlushResult> {
    await this.ready;
    let applied = 0;
    const dropped: ShoppingOperation[] = [];
    while (this.operations.length) {
      const operation = this.operations[0];
      this.inFlight = operation.opId;
      try {
        await execute(operation);
        applied += 1;
      } catch (error) {
        if (isTransientShoppingError(error)) {
          this.inFlight = null;
          this.failures += 1;
          return { status: "retry", applied, dropped, delayMs: outboxRetryDelay(this.failures), error };
        }
        dropped.push(operation);
      }
      this.inFlight = null;
      this.failures = 0;
      this.operations = this.operations.filter((candidate) => candidate.opId !== operation.opId);
      await this.persist();
    }
    return { status: "synced", applied, dropped };
  }
}

function withFields(item: ShoppingItem, patch: ShoppingItemPatch): ShoppingItem {
  return {
    ...item,
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.quantity !== undefined ? { quantity: patch.quantity } : {}),
    ...(patch.unit !== undefined ? { unit: patch.unit } : {}),
    ...(patch.category !== undefined ? { category: patch.category } : {}),
    ...(patch.note !== undefined ? { note: patch.note } : {}),
  };
}

/**
 * Applies operations to a list of items. Idempotent, so it is safe to rebase the queue on
 * freshly fetched server data or on a cached snapshot that already includes some of them.
 */
export function applyShoppingOperations(items: ShoppingItem[], operations: readonly ShoppingOperationInput[]) {
  return operations.reduce<ShoppingItem[]>((current, operation) => {
    switch (operation.kind) {
      case "create": {
        const existing = current.find((item) => item.id === operation.itemId);
        if (existing) return current.map((item) => item.id === operation.itemId ? withFields(item, operation.fields) : item);
        return [...current, {
          id: operation.itemId,
          ...operation.fields,
          completed: false,
          completedAt: null,
          createdAt: operation.createdAt,
        }];
      }
      case "update":
        return current.map((item) => item.id === operation.itemId ? withFields(item, operation.patch) : item);
      case "complete":
        return current.map((item) => item.id === operation.itemId ? {
          ...item,
          completed: operation.completedAt !== null,
          completedAt: operation.completedAt,
        } : item);
      case "delete":
        return current.filter((item) => item.id !== operation.itemId);
    }
    return current;
  }, items);
}

/** Fields that differ between an item and an edit: only these are sent (last write wins per field). */
export function shoppingItemPatch(item: ShoppingItem, fields: ShoppingItemFields): ShoppingItemPatch {
  const patch: ShoppingItemPatch = {};
  if (fields.title !== item.title) patch.title = fields.title;
  if (fields.quantity !== item.quantity) patch.quantity = fields.quantity;
  if (fields.unit !== item.unit) patch.unit = fields.unit;
  if (fields.category !== item.category) patch.category = fields.category;
  if (fields.note !== item.note) patch.note = fields.note;
  return patch;
}

export function memoryOutboxStorage(initial: ShoppingOperation[] = []): OutboxStorage & { saved: ShoppingOperation[] } {
  const storage = {
    saved: [...initial],
    load: async () => [...storage.saved],
    save: async (operations: ShoppingOperation[]) => { storage.saved = [...operations]; },
  };
  return storage;
}
