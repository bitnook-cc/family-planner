import { demoDataEnabled, demoWeather } from "../../data/demoData";
import { useDebugMount } from "../../lib/debug";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { getWeatherForecast } from "../../integrations/weather";
import type { WeatherSnapshot } from "../../integrations/weather";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { WeatherContext } from "./WeatherContext";
import type { WeatherContextValue, WeatherState } from "./WeatherContext";
import { readWeatherSnapshot, writeWeatherSnapshot } from "./weatherStorage";

export const WEATHER_REFRESH_INTERVAL_MS = 15 * 60_000;

function cacheMatchesLocation(
  weather: WeatherSnapshot,
  location: { latitude: number; longitude: number },
) {
  return weather.latitude === location.latitude && weather.longitude === location.longitude;
}

export function WeatherProvider({ children }: { children: ReactNode }) {
  useDebugMount("WeatherProvider");
  const { status } = useAuth();
  const { household } = useHousehold();
  const location = household?.weatherLocation ?? null;
  const scopeKey = status === "signedIn" && household && location
    ? `${household.id}:${location.latitude}:${location.longitude}`
    : null;
  const scopeRef = useRef(scopeKey);
  const loadingRef = useRef(false);
  const weatherRef = useRef<WeatherSnapshot | null>(null);
  const [state, setState] = useState<WeatherState>("unconfigured");
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    scopeRef.current = scopeKey;
  }, [scopeKey]);

  const refresh = useCallback(async () => {
    if (!scopeKey || !household || !location || loadingRef.current) return;
    const requestScope = scopeKey;
    loadingRef.current = true;
    try {
      const result = await getWeatherForecast(household.id);
      if (scopeRef.current !== requestScope) return;
      weatherRef.current = result;
      setWeather(result);
      setState("ready");
      setError(null);
      await writeWeatherSnapshot({ version: 1, householdId: household.id, weather: result });
    } catch {
      if (scopeRef.current !== requestScope) return;
      setState((current) => weatherRef.current || current === "ready" ? "offline" : "error");
      setError(weatherRef.current
        ? "Weather refresh failed. Showing the last forecast."
        : "Weather could not be loaded.");
    } finally {
      loadingRef.current = false;
    }
  }, [household, location, scopeKey]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      if (!scopeKey || !household || !location) {
        weatherRef.current = null;
        setWeather(null);
        setError(null);
        setState("unconfigured");
        return;
      }

      const requestScope = scopeKey;
      weatherRef.current = null;
      setWeather(null);
      setError(null);
      setState("loading");
      const cached = await readWeatherSnapshot(household.id);
      if (!active || scopeRef.current !== requestScope) return;
      if (cached && cacheMatchesLocation(cached.weather, location)) {
        weatherRef.current = cached.weather;
        setWeather(cached.weather);
        setState("ready");
      }
      await refresh();
    });
    return () => {
      active = false;
    };
  }, [household, location, refresh, scopeKey]);

  useEffect(() => {
    if (!scopeKey) return;
    const refreshNow = () => void refresh();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshNow();
    };
    const interval = window.setInterval(refreshNow, WEATHER_REFRESH_INTERVAL_MS);
    window.addEventListener("focus", refreshNow);
    window.addEventListener("online", refreshNow);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshNow);
      window.removeEventListener("online", refreshNow);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refresh, scopeKey]);

  const demo = status === "unconfigured" && demoDataEnabled && household;
  const value = useMemo<WeatherContextValue>(() => demo
    ? { state: "ready", weather: demoWeather(demo.timezone), error: null, refresh }
    : { state, weather, error, refresh }, [demo, error, refresh, state, weather]);

  return <WeatherContext.Provider value={value}>{children}</WeatherContext.Provider>;
}
