import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  MapPin,
  Moon,
  Snowflake,
  Sun,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { useWeather } from "./WeatherContext";

function WeatherIcon({ code, isDay = true, size }: { code: number; isDay?: boolean; size: number }) {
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

export function HeaderWeather() {
  const { state, weather } = useWeather();
  if (!weather) {
    return (
      <NavLink className="weather-pill weather-empty" to="/settings">
        <MapPin size={20} aria-hidden="true" />
        <span>{state === "loading" ? "…" : "Set location"}</span>
      </NavLink>
    );
  }

  const detail = weather.insight ??
    `${weather.current.condition} · H ${Math.round(weather.today.high)}° / L ${Math.round(weather.today.low)}°`;
  return (
    <div
      className={`weather-pill${state === "offline" ? " stale" : ""}`}
      aria-label={`${Math.round(weather.current.temperature)} degrees, ${detail}`}
    >
      <WeatherIcon code={weather.current.weatherCode} isDay={weather.current.isDay} size={22} />
      <span className="weather-temperature">{Math.round(weather.current.temperature)}°</span>
      <span className="weather-detail">{detail}</span>
    </div>
  );
}

export function WeatherPanel() {
  const { state, weather, error } = useWeather();
  if (!weather) {
    return (
      <section className="panel weather-panel">
        <div><p className="section-eyebrow">Weather</p><h2>{state === "loading" ? "Loading forecast…" : "Add your location"}</h2></div>
        <p>{error ?? "Choose a general household location in Settings to show local conditions."}</p>
        {state !== "loading" ? <NavLink className="text-link" to="/settings">Open weather settings</NavLink> : null}
      </section>
    );
  }

  return (
    <section className="panel weather-panel">
      <div className="weather-panel-heading">
        <div><p className="section-eyebrow">Weather · {weather.locationName}</p><h2>{weather.current.condition}</h2></div>
        <WeatherIcon code={weather.current.weatherCode} isDay={weather.current.isDay} size={34} />
      </div>
      <div className="weather-current-row">
        <strong>{Math.round(weather.current.temperature)}°</strong>
        <span>Feels like {Math.round(weather.current.apparentTemperature)}°</span>
        <span>High {Math.round(weather.today.high)}° · Low {Math.round(weather.today.low)}°</span>
      </div>
      {weather.insight ? <p className="weather-insight">{weather.insight}</p> : null}
      <div className="hourly-weather" aria-label="Upcoming hourly weather">
        {weather.hourly.slice(0, 5).map((hour) => {
          return (
            <div key={hour.time}>
              <span>{hourLabel(hour.time)}</span>
              <WeatherIcon code={hour.weatherCode} size={19} />
              <strong>{Math.round(hour.temperature)}°</strong>
              <small>{hour.precipitationProbability}%</small>
            </div>
          );
        })}
      </div>
      <div className="weather-attribution">
        {state === "offline" ? <span>{error}</span> : <span>Updated {new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit" }).format(new Date(weather.updatedAt))}</span>}
        <a href={weather.attribution.url} rel="noreferrer" target="_blank">{weather.attribution.label}</a>
      </div>
    </section>
  );
}
