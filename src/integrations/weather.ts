import { supabase } from "./supabase/client";

export interface WeatherLocationResult {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface WeatherPeriod {
  date: string;
  high: number;
  low: number;
  precipitationProbability: number;
  condition: string;
  weatherCode: number;
}

export interface WeatherSnapshot {
  locationName: string;
  latitude: number;
  longitude: number;
  timeZone: string;
  updatedAt: string;
  current: {
    temperature: number;
    apparentTemperature: number;
    condition: string;
    weatherCode: number;
    isDay: boolean;
    windSpeed: number;
  };
  today: WeatherPeriod;
  hourly: Array<{
    time: string;
    temperature: number;
    precipitationProbability: number;
    condition: string;
    weatherCode: number;
  }>;
  daily: WeatherPeriod[];
  insight: string | null;
  attribution: { label: string; url: string };
}

async function invokeWeather<T>(body: Record<string, unknown>) {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.functions.invoke<T>("weather", { body });
  if (error) throw error;
  if (!data) throw new Error("The weather service returned no data");
  return data;
}

export async function getWeatherForecast(householdId: string) {
  const result = await invokeWeather<{ weather: WeatherSnapshot }>({
    action: "forecast",
    householdId,
  });
  return result.weather;
}

export async function searchWeatherLocations(householdId: string, query: string) {
  const result = await invokeWeather<{ locations: WeatherLocationResult[] }>({
    action: "searchLocations",
    householdId,
    query,
  });
  return result.locations;
}
