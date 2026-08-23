export interface WeatherLocationResult {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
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
  today: {
    date: string;
    high: number;
    low: number;
    precipitationProbability: number;
    condition: string;
    weatherCode: number;
  };
  hourly: Array<{
    time: string;
    temperature: number;
    precipitationProbability: number;
    condition: string;
    weatherCode: number;
  }>;
  daily: Array<{
    date: string;
    high: number;
    low: number;
    precipitationProbability: number;
    condition: string;
    weatherCode: number;
  }>;
  insight: string | null;
  attribution: { label: string; url: string };
}

interface GeocodingResponse {
  results?: Array<{
    id: number;
    name: string;
    latitude: number;
    longitude: number;
    timezone?: string;
    admin1?: string;
    country?: string;
  }>;
}

interface ForecastResponse {
  timezone: string;
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    is_day: number;
    weather_code: number;
    wind_speed_10m: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: number[];
    weather_code: number[];
  };
  daily: {
    time: string[];
    weather_code: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_probability_max: number[];
  };
}

function responseError(response: Response, service: string) {
  return new Error(`${service} returned ${response.status}`);
}

export function weatherCondition(code: number) {
  if (code === 0) return "Clear";
  if (code === 1) return "Mostly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if ([45, 48].includes(code)) return "Foggy";
  if ([51, 53, 55].includes(code)) return "Drizzle";
  if ([56, 57].includes(code)) return "Freezing drizzle";
  if ([61, 63, 65].includes(code)) return "Rain";
  if ([66, 67].includes(code)) return "Freezing rain";
  if ([71, 73, 75, 77].includes(code)) return "Snow";
  if ([80, 81, 82].includes(code)) return "Rain showers";
  if ([85, 86].includes(code)) return "Snow showers";
  if ([95, 96, 99].includes(code)) return "Thunderstorms";
  return "Mixed conditions";
}

function locationLabel(result: NonNullable<GeocodingResponse["results"]>[number]) {
  return [...new Set([result.name, result.admin1, result.country].filter(Boolean))].join(", ");
}

export async function searchWeatherLocations(query: string): Promise<WeatherLocationResult[]> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", query);
  url.searchParams.set("count", "6");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");

  const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw responseError(response, "Weather location search");
  const payload = await response.json() as GeocodingResponse;
  return (payload.results ?? []).map((result) => ({
    id: String(result.id),
    name: locationLabel(result),
    latitude: result.latitude,
    longitude: result.longitude,
    timezone: result.timezone ?? "auto",
  }));
}

function formatHour(value: string) {
  const hour = Number(value.slice(11, 13));
  if (!Number.isFinite(hour)) return "later";
  return `${hour % 12 || 12} ${hour >= 12 ? "pm" : "am"}`;
}

function weatherInsight(payload: ForecastResponse) {
  const high = payload.daily.temperature_2m_max[0];
  const low = payload.daily.temperature_2m_min[0];
  const dailyCode = payload.daily.weather_code[0];
  if ([95, 96, 99].includes(dailyCode)) return "Thunderstorms are possible today.";
  if (high >= 35) return `A hot day is expected, reaching ${Math.round(high)}°.`;
  if (low <= 2) return `A cold start is expected, near ${Math.round(low)}°.`;

  const currentIndex = Math.max(
    0,
    payload.hourly.time.findIndex((time) => time >= payload.current.time.slice(0, 13)),
  );
  const rainIndex = payload.hourly.precipitation_probability.findIndex(
    (probability, index) => index >= currentIndex && index < currentIndex + 12 && probability >= 50,
  );
  return rainIndex >= 0
    ? `Rain is likely around ${formatHour(payload.hourly.time[rainIndex])}.`
    : null;
}

export async function weatherForecast(
  locationName: string,
  latitude: number,
  longitude: number,
  timeZone: string,
): Promise<WeatherSnapshot> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(latitude));
  url.searchParams.set("longitude", String(longitude));
  url.searchParams.set(
    "current",
    "temperature_2m,apparent_temperature,is_day,weather_code,wind_speed_10m",
  );
  url.searchParams.set(
    "hourly",
    "temperature_2m,precipitation_probability,weather_code",
  );
  url.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
  );
  url.searchParams.set("timezone", timeZone);
  url.searchParams.set("forecast_days", "3");

  const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw responseError(response, "Weather forecast");
  const payload = await response.json() as ForecastResponse;
  const currentHour = payload.current.time.slice(0, 13);
  const firstHour = Math.max(
    0,
    payload.hourly.time.findIndex((time) => time >= currentHour),
  );
  const daily = payload.daily.time.map((date, index) => ({
    date,
    high: payload.daily.temperature_2m_max[index],
    low: payload.daily.temperature_2m_min[index],
    precipitationProbability: payload.daily.precipitation_probability_max[index] ?? 0,
    condition: weatherCondition(payload.daily.weather_code[index]),
    weatherCode: payload.daily.weather_code[index],
  }));

  return {
    locationName,
    latitude,
    longitude,
    timeZone: payload.timezone,
    updatedAt: new Date().toISOString(),
    current: {
      temperature: payload.current.temperature_2m,
      apparentTemperature: payload.current.apparent_temperature,
      condition: weatherCondition(payload.current.weather_code),
      weatherCode: payload.current.weather_code,
      isDay: payload.current.is_day === 1,
      windSpeed: payload.current.wind_speed_10m,
    },
    today: daily[0],
    hourly: payload.hourly.time.slice(firstHour, firstHour + 12).map((time, offset) => {
      const index = firstHour + offset;
      return {
        time,
        temperature: payload.hourly.temperature_2m[index],
        precipitationProbability: payload.hourly.precipitation_probability[index] ?? 0,
        condition: weatherCondition(payload.hourly.weather_code[index]),
        weatherCode: payload.hourly.weather_code[index],
      };
    }),
    daily,
    insight: weatherInsight(payload),
    attribution: { label: "Weather data by Open-Meteo", url: "https://open-meteo.com/" },
  };
}
