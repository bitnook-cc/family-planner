import { createContext, useContext } from "react";
import type { WeatherSnapshot } from "../../integrations/weather";

export type WeatherState = "idle" | "loading" | "ready" | "offline" | "unconfigured" | "error";

export interface WeatherContextValue {
  state: WeatherState;
  weather: WeatherSnapshot | null;
  error: string | null;
  refresh: () => Promise<void>;
}

export const WeatherContext = createContext<WeatherContextValue>({
  state: "unconfigured",
  weather: null,
  error: null,
  refresh: async () => undefined,
});

export function useWeather() {
  return useContext(WeatherContext);
}
