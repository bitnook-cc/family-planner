import type { ShoppingItem } from "../../integrations/shopping";
import type { OutboxStorage, ShoppingOperation } from "./shoppingOutbox";

const databaseName = "family-planner-shopping";
const databaseVersion = 2;
const storeName = "shopping-snapshots";
const outboxStoreName = "shopping-outbox";

export interface ShoppingSnapshot {
  householdId: string;
  syncedAt: string;
  items: ShoppingItem[];
}

function openDatabase() {
  if (typeof indexedDB === "undefined") return Promise.resolve<IDBDatabase | null>(null);

  return new Promise<IDBDatabase | null>((resolve) => {
    const request = indexedDB.open(databaseName, databaseVersion);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const name of [storeName, outboxStoreName]) {
        if (!database.objectStoreNames.contains(name)) {
          database.createObjectStore(name, { keyPath: "householdId" });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

function isSnapshot(value: unknown): value is ShoppingSnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ShoppingSnapshot>;
  return typeof candidate.householdId === "string"
    && typeof candidate.syncedAt === "string"
    && Array.isArray(candidate.items);
}

export async function readShoppingSnapshot(householdId: string) {
  const database = await openDatabase();
  if (!database) return null;

  return new Promise<ShoppingSnapshot | null>((resolve) => {
    const transaction = database.transaction(storeName, "readonly");
    const request = transaction.objectStore(storeName).get(householdId);
    request.onsuccess = () => resolve(isSnapshot(request.result) ? request.result : null);
    request.onerror = () => resolve(null);
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => {
      database.close();
      resolve(null);
    };
  });
}

export async function writeShoppingSnapshot(snapshot: ShoppingSnapshot) {
  const database = await openDatabase();
  if (!database) return;

  await new Promise<void>((resolve) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put(snapshot);
    transaction.oncomplete = () => {
      database.close();
      resolve();
    };
    transaction.onerror = () => {
      database.close();
      resolve();
    };
    transaction.onabort = () => {
      database.close();
      resolve();
    };
  });
}

interface OutboxRecord {
  householdId: string;
  operations: ShoppingOperation[];
}

function isOutboxRecord(value: unknown): value is OutboxRecord {
  return Boolean(value && typeof value === "object" && Array.isArray((value as Partial<OutboxRecord>).operations));
}

/**
 * Durable per-household outbox. The whole queue is stored as one record, so every save is
 * atomic and order is preserved. Without IndexedDB (private mode, tests) it lives in memory.
 */
export function indexedDbOutboxStorage(householdId: string): OutboxStorage {
  let fallback: ShoppingOperation[] = [];
  return {
    load: async () => {
      const database = await openDatabase();
      if (!database) return fallback;
      return new Promise<ShoppingOperation[]>((resolve) => {
        const transaction = database.transaction(outboxStoreName, "readonly");
        const request = transaction.objectStore(outboxStoreName).get(householdId);
        request.onsuccess = () => resolve(isOutboxRecord(request.result) ? request.result.operations : []);
        request.onerror = () => resolve([]);
        transaction.oncomplete = () => database.close();
        transaction.onerror = () => {
          database.close();
          resolve([]);
        };
      });
    },
    save: async (operations) => {
      fallback = operations;
      const database = await openDatabase();
      if (!database) return;
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(outboxStoreName, "readwrite");
        const store = transaction.objectStore(outboxStoreName);
        if (operations.length) store.put({ householdId, operations } satisfies OutboxRecord);
        else store.delete(householdId);
        transaction.oncomplete = () => {
          database.close();
          resolve();
        };
        transaction.onerror = () => {
          database.close();
          reject(transaction.error ?? new Error("The shopping outbox could not be saved"));
        };
        transaction.onabort = () => {
          database.close();
          reject(transaction.error ?? new Error("The shopping outbox could not be saved"));
        };
      });
    },
  };
}
