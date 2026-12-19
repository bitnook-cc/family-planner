import { afterEach, describe, expect, it, vi } from "vitest";
import type { ShoppingItem, ShoppingItemFields } from "../../integrations/shopping";
import {
  applyShoppingOperations,
  isTransientShoppingError,
  memoryOutboxStorage,
  outboxRetryDelay,
  OUTBOX_MAX_DELAY_MS,
  shoppingItemPatch,
  ShoppingOutbox,
} from "./shoppingOutbox";
import type { ShoppingOperation } from "./shoppingOutbox";

const fields = (title: string, overrides: Partial<ShoppingItemFields> = {}): ShoppingItemFields => ({
  title, quantity: null, unit: null, category: "Dairy", note: null, ...overrides,
});
const create = (itemId: string, title = itemId) => ({ kind: "create" as const, itemId, fields: fields(title), createdAt: "2026-12-08T00:00:00.000Z" });
const networkError = () => new TypeError("Failed to fetch");
const checkViolation = () => Object.assign(new Error("violates check constraint"), { code: "23514" });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("shopping outbox", () => {
  it("persists queued operations in order and restores them after a reload", async () => {
    const storage = memoryOutboxStorage();
    const outbox = new ShoppingOutbox(storage);
    await outbox.enqueue(create("milk"));
    await outbox.enqueue({ kind: "complete", itemId: "bread", completedAt: "2026-12-08T01:00:00.000Z" });
    await outbox.enqueue({ kind: "delete", itemId: "eggs" });

    expect(storage.saved.map((operation) => operation.kind)).toEqual(["create", "complete", "delete"]);

    const reloaded = new ShoppingOutbox(storage);
    await reloaded.ready;
    expect(reloaded.pending.map((operation) => operation.itemId)).toEqual(["milk", "bread", "eggs"]);
  });

  it("replays operations strictly in order and empties the queue", async () => {
    const storage = memoryOutboxStorage();
    const outbox = new ShoppingOutbox(storage);
    await outbox.enqueue(create("a"));
    await outbox.enqueue(create("b"));
    await outbox.enqueue({ kind: "complete", itemId: "a", completedAt: "2026-12-08T01:00:00.000Z" });
    const sent: string[] = [];

    const result = await outbox.flush(async (operation) => { sent.push(`${operation.kind}:${operation.itemId}`); });

    expect(sent).toEqual(["create:a", "create:b", "complete:a"]);
    expect(result).toMatchObject({ status: "synced", applied: 3 });
    expect(outbox.pending).toHaveLength(0);
    expect(storage.saved).toHaveLength(0);
  });

  it("ignores a re-queued operation id (idempotent enqueue)", async () => {
    const outbox = new ShoppingOutbox(memoryOutboxStorage());
    await outbox.enqueue({ ...create("milk"), opId: "op-1" });
    await outbox.enqueue({ ...create("milk"), opId: "op-1" });
    expect(outbox.pending).toHaveLength(1);
  });

  it("shares one replay between concurrent flushes so nothing is sent twice", async () => {
    const outbox = new ShoppingOutbox(memoryOutboxStorage());
    await outbox.enqueue(create("milk"));
    const execute = vi.fn(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
    await Promise.all([outbox.flush(execute), outbox.flush(execute), outbox.flush(execute)]);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("stops on a transient failure, keeps the remaining operations and backs off", async () => {
    const storage = memoryOutboxStorage();
    const outbox = new ShoppingOutbox(storage);
    await outbox.enqueue(create("a"));
    await outbox.enqueue(create("b"));
    await outbox.enqueue(create("c"));
    const execute = vi.fn(async (operation: ShoppingOperation) => {
      if (operation.itemId === "b") throw networkError();
    });

    const first = await outbox.flush(execute);
    expect(first).toMatchObject({ status: "retry", applied: 1, delayMs: 2_000 });
    expect(outbox.pending.map((operation) => operation.itemId)).toEqual(["b", "c"]);
    expect(storage.saved.map((operation) => operation.itemId)).toEqual(["b", "c"]);

    const second = await outbox.flush(execute);
    expect(second).toMatchObject({ status: "retry", applied: 0, delayMs: 4_000 });
    expect(outbox.attempts).toBe(2);

    execute.mockImplementation(async () => undefined);
    const third = await outbox.flush(execute);
    expect(third).toMatchObject({ status: "synced", applied: 2 });
    expect(outbox.attempts).toBe(0);
    expect(execute.mock.calls.map(([operation]) => operation.itemId)).toEqual(["a", "b", "b", "b", "c"]);
  });

  it("drops an operation the server permanently rejects so the queue keeps moving", async () => {
    const outbox = new ShoppingOutbox(memoryOutboxStorage());
    await outbox.enqueue(create("bad"));
    await outbox.enqueue(create("good"));
    const result = await outbox.flush(async (operation) => {
      if (operation.itemId === "bad") throw checkViolation();
    });
    expect(result.status).toBe("synced");
    expect(result.dropped.map((operation) => operation.itemId)).toEqual(["bad"]);
    expect(outbox.pending).toHaveLength(0);
  });

  it("classifies errors and caps the backoff", () => {
    expect(isTransientShoppingError(networkError())).toBe(true);
    expect(isTransientShoppingError({ code: "", message: "TypeError: Failed to fetch" })).toBe(true);
    expect(isTransientShoppingError({ code: "57014" })).toBe(true);
    expect(isTransientShoppingError({ code: "PGRST301" })).toBe(true);
    expect(isTransientShoppingError(checkViolation())).toBe(false);
    expect(isTransientShoppingError({ code: "42501" })).toBe(false);
    vi.stubGlobal("navigator", { onLine: false });
    expect(isTransientShoppingError(checkViolation())).toBe(true);
    expect(outboxRetryDelay(1)).toBe(2_000);
    expect(outboxRetryDelay(3)).toBe(8_000);
    expect(outboxRetryDelay(50)).toBe(OUTBOX_MAX_DELAY_MS);
  });

  it("compacts changes made offline to an item that never reached the server", async () => {
    const outbox = new ShoppingOutbox(memoryOutboxStorage());
    await outbox.enqueue(create("milk", "Milk"));
    await outbox.enqueue({ kind: "update", itemId: "milk", patch: { quantity: 2 } });
    expect(outbox.pending).toHaveLength(1);
    expect(outbox.pending[0]).toMatchObject({ kind: "create", fields: { title: "Milk", quantity: 2 } });

    await outbox.enqueue({ kind: "delete", itemId: "milk" });
    expect(outbox.pending).toHaveLength(0);
  });

  it("collapses repeated ticks and keeps a delete for items already on the server", async () => {
    const outbox = new ShoppingOutbox(memoryOutboxStorage());
    await outbox.enqueue({ kind: "complete", itemId: "eggs", completedAt: "2026-12-08T01:00:00.000Z" });
    await outbox.enqueue({ kind: "complete", itemId: "eggs", completedAt: null });
    expect(outbox.pending).toHaveLength(1);
    expect(outbox.pending[0]).toMatchObject({ completedAt: null });

    await outbox.enqueue({ kind: "delete", itemId: "eggs" });
    expect(outbox.pending.map((operation) => operation.kind)).toEqual(["delete"]);
  });

  it("does not rewrite an operation while it is being sent", async () => {
    const outbox = new ShoppingOutbox(memoryOutboxStorage());
    await outbox.enqueue(create("milk", "Milk"));
    const sent: ShoppingOperation[] = [];
    let release: () => void = () => undefined;
    const flushing = outbox.flush(async (operation) => {
      sent.push(structuredClone(operation));
      if (sent.length === 1) await new Promise<void>((resolve) => { release = resolve; });
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await outbox.enqueue({ kind: "update", itemId: "milk", patch: { title: "Oat milk" } });
    await outbox.enqueue({ kind: "delete", itemId: "milk" });
    release();
    await flushing;
    // The in-flight create cannot be cancelled, so the delete must follow it.
    expect(sent.map((operation) => operation.kind)).toEqual(["create", "delete"]);
  });
});

describe("applying operations", () => {
  const item: ShoppingItem = {
    id: "milk", title: "Milk", quantity: 1, unit: null, category: "Dairy", note: null,
    completed: false, completedAt: null, createdAt: "2026-12-01T00:00:00.000Z",
  };

  it("is idempotent, so the queue can be rebased on server data or a cached snapshot", () => {
    const operations = [
      { ...create("bread", "Bread"), opId: "1", queuedAt: "" },
      { kind: "update" as const, itemId: "milk", patch: { quantity: 2 }, opId: "2", queuedAt: "" },
      { kind: "complete" as const, itemId: "milk", completedAt: "2026-12-08T01:00:00.000Z", opId: "3", queuedAt: "" },
      { kind: "delete" as const, itemId: "gone", opId: "4", queuedAt: "" },
    ];
    const once = applyShoppingOperations([item], operations);
    expect(applyShoppingOperations(once, operations)).toEqual(once);
    expect(once.map((candidate) => candidate.id)).toEqual(["milk", "bread"]);
    expect(once[0]).toMatchObject({ quantity: 2, completed: true });
  });

  it("patches only fields that changed (last write wins per field)", () => {
    expect(shoppingItemPatch(item, { title: "Milk", quantity: 2, unit: null, category: "Dairy", note: null })).toEqual({ quantity: 2 });
    const remote = { ...item, note: "Full cream" };
    expect(applyShoppingOperations([remote], [{ kind: "update", itemId: "milk", patch: { quantity: 2 } }])[0])
      .toMatchObject({ quantity: 2, note: "Full cream" });
  });
});
