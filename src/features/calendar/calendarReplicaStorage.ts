import type { CalendarReplicaSnapshot } from "./CalendarReplicaContext";

const databaseName = "family-planner";
const databaseVersion = 1;
const storeName = "calendar-replicas";

function openDatabase() {
  if (typeof indexedDB === "undefined") return Promise.resolve<IDBDatabase | null>(null);

  return new Promise<IDBDatabase | null>((resolve) => {
    const request = indexedDB.open(databaseName, databaseVersion);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(storeName)) {
        database.createObjectStore(storeName, { keyPath: "householdId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

function isSnapshot(value: unknown): value is CalendarReplicaSnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CalendarReplicaSnapshot>;
  return candidate.version === 1 &&
    typeof candidate.householdId === "string" &&
    typeof candidate.calendarId === "string" &&
    typeof candidate.syncedAt === "string" &&
    Array.isArray(candidate.windows);
}

export async function readCalendarReplica(householdId: string) {
  const database = await openDatabase();
  if (!database) return null;

  return new Promise<CalendarReplicaSnapshot | null>((resolve) => {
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

export async function writeCalendarReplica(snapshot: CalendarReplicaSnapshot) {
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

export async function deleteCalendarReplica(householdId: string) {
  const database = await openDatabase();
  if (!database) return;

  await new Promise<void>((resolve) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).delete(householdId);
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
