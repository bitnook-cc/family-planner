import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Moon,
  Snowflake,
  Sun,
} from "lucide-react";
import { useWeather } from "./WeatherContext";

export function WeatherIcon({ code, isDay = true, size }: { code: number; isDay?: boolean; size: number }) {
  if (code === 0) return isDay
    ? <Sun size={size} aria-hidden="true" />
    : <Moon size={size} aria-hidden="true" />;
  if ([1, 2].includes(code)) return <CloudSun size={size} aria-hidden="true" />;
  if (code === 3) return <Cloud size={size} aria-hidden="true" />;
  if ([45, 48].includes(code)) return <CloudFog size={size} aria-hidden="true" />;
  if ([71, 73, 75, 77, 85, 86].includes(code)) return <Snowflake size={size} aria-hidden="true" />;
  if ([95, 96, 99].includes(code)) return <CloudLightning size={size} aria-hidden="true" />;
  return <CloudRain size={size} aria-hidden="true" />;
}

function hourLabel(value: string) {
  const hour = Number(value.slice(11, 13));
  if (!Number.isFinite(hour)) return value;
  return `${hour % 12 || 12}${hour >= 12 ? "pm" : "am"}`;
}

export function WeatherPanel() {
  const { state, weather, error } = useWeather();
  // Weather is optional context: without a location the dashboard simply omits it.
  if (!weather) return null;

  return (
    <section className="card weather-card" aria-label={`Weather in ${weather.locationName}`}>
      <div className="weather-now">
        <WeatherIcon code={weather.current.weatherCode} isDay={weather.current.isDay} size={40} />
        <div>
          <strong className="weather-temp">{Math.round(weather.current.temperature)}°</strong>
          <span className="weather-condition">{weather.current.condition}</span>
        </div>
        <div className="weather-range">
          <span>H {Math.round(weather.today.high)}°</span>
          <span>L {Math.round(weather.today.low)}°</span>
        </div>
      </div>
      {weather.insight ? <p className="weather-insight">{weather.insight}</p> : null}
      <div className="hourly-weather" aria-label="Upcoming hourly weather">
        {weather.hourly.slice(0, 6).map((hour) => (
          <div key={hour.time}>
            <span>{hourLabel(hour.time)}</span>
            <WeatherIcon code={hour.weatherCode} size={20} />
            <strong>{Math.round(hour.temperature)}°</strong>
            <small className={hour.precipitationProbability >= 40 ? "wet" : undefined}>{hour.precipitationProbability}%</small>
          </div>
        ))}
      </div>
      <div className="weather-attribution">
        <span>{state === "offline" ? error : `${weather.locationName} · updated ${new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit" }).format(new Date(weather.updatedAt))}`}</span>
        <a href={weather.attribution.url} rel="noreferrer" target="_blank">{weather.attribution.label}</a>
      </div>
    </section>
  );
}
