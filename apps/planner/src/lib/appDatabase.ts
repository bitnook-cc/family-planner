const databaseName = "family-planner";
const databaseVersion = 2;

export const appStores = {
  calendarReplicas: "calendar-replicas",
  weatherSnapshots: "weather-snapshots",
} as const;

export function openAppDatabase() {
  if (typeof indexedDB === "undefined") return Promise.resolve<IDBDatabase | null>(null);

  return new Promise<IDBDatabase | null>((resolve) => {
    const request = indexedDB.open(databaseName, databaseVersion);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const storeName of Object.values(appStores)) {
        if (!database.objectStoreNames.contains(storeName)) {
          database.createObjectStore(storeName, { keyPath: "householdId" });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}
