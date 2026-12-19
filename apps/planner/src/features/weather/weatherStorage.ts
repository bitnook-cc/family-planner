import type { WeatherSnapshot } from "../../integrations/weather";
import { appStores, openAppDatabase } from "../../lib/appDatabase";

export interface CachedWeatherSnapshot {
  version: 1;
  householdId: string;
  weather: WeatherSnapshot;
}

function isCachedWeather(value: unknown): value is CachedWeatherSnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<CachedWeatherSnapshot>;
  return candidate.version === 1 &&
    typeof candidate.householdId === "string" &&
    Boolean(candidate.weather) &&
    typeof candidate.weather?.updatedAt === "string";
}

export async function readWeatherSnapshot(householdId: string) {
  const database = await openAppDatabase();
  if (!database) return null;

  return new Promise<CachedWeatherSnapshot | null>((resolve) => {
    const transaction = database.transaction(appStores.weatherSnapshots, "readonly");
    const request = transaction.objectStore(appStores.weatherSnapshots).get(householdId);
    request.onsuccess = () => resolve(isCachedWeather(request.result) ? request.result : null);
    request.onerror = () => resolve(null);
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => {
      database.close();
      resolve(null);
    };
  });
}

export async function writeWeatherSnapshot(snapshot: CachedWeatherSnapshot) {
  const database = await openAppDatabase();
  if (!database) return;

  await new Promise<void>((resolve) => {
    const transaction = database.transaction(appStores.weatherSnapshots, "readwrite");
    transaction.objectStore(appStores.weatherSnapshots).put(snapshot);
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
