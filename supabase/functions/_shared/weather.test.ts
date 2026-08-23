import { afterEach, describe, expect, it, vi } from "vitest";
import {
  searchWeatherLocations,
  weatherCondition,
  weatherForecast,
} from "./weather";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Open-Meteo weather adapter", () => {
  it("maps WMO weather codes to household-friendly labels", () => {
    expect(weatherCondition(0)).toBe("Clear");
    expect(weatherCondition(63)).toBe("Rain");
    expect(weatherCondition(95)).toBe("Thunderstorms");
    expect(weatherCondition(500)).toBe("Mixed conditions");
  });

  it("normalizes location search results", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      results: [{
        id: 2147714,
        name: "Sydney",
        admin1: "New South Wales",
        country: "Australia",
        latitude: -33.8678,
        longitude: 151.2073,
        timezone: "Australia/Sydney",
      }],
    }), { status: 200 }));

    await expect(searchWeatherLocations("Sydney")).resolves.toEqual([{
      id: "2147714",
      name: "Sydney, New South Wales, Australia",
      latitude: -33.8678,
      longitude: 151.2073,
      timezone: "Australia/Sydney",
    }]);
    expect(String(fetchMock.mock.calls[0][0])).toContain("name=Sydney");
  });

  it("normalizes a forecast and produces a decision-oriented rain insight", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      timezone: "Australia/Sydney",
      current: {
        time: "2026-08-24T14:15",
        temperature_2m: 18.4,
        apparent_temperature: 17.2,
        is_day: 1,
        weather_code: 2,
        wind_speed_10m: 12.1,
      },
      hourly: {
        time: ["2026-08-24T14:00", "2026-08-24T15:00", "2026-08-24T16:00"],
        temperature_2m: [18.4, 17.8, 17.1],
        precipitation_probability: [10, 20, 65],
        weather_code: [2, 2, 61],
      },
      daily: {
        time: ["2026-08-24", "2026-08-25", "2026-08-26"],
        weather_code: [61, 2, 0],
        temperature_2m_max: [20, 22, 24],
        temperature_2m_min: [11, 12, 13],
        precipitation_probability_max: [65, 15, 5],
      },
    }), { status: 200 }));

    const forecast = await weatherForecast(
      "Sydney, New South Wales, Australia",
      -33.8678,
      151.2073,
      "Australia/Sydney",
    );

    expect(forecast.current.condition).toBe("Partly cloudy");
    expect(forecast.today).toMatchObject({
      date: "2026-08-24",
      condition: "Rain",
      high: 20,
      low: 11,
    });
    expect(forecast.hourly).toHaveLength(3);
    expect(forecast.insight).toBe("Rain is likely around 4 pm.");
    expect(forecast.attribution.label).toContain("Open-Meteo");
  });
});
