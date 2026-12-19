import type { CalendarReplicaSnapshot } from "./CalendarReplicaContext";
import { appStores, openAppDatabase } from "../../lib/appDatabase";

const storeName = appStores.calendarReplicas;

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
  const database = await openAppDatabase();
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
  const database = await openAppDatabase();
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
  const database = await openAppDatabase();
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
