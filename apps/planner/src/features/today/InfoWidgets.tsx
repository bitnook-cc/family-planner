import { NavLink } from "react-router-dom";
import { CloudOff } from "lucide-react";
import { useHousehold } from "../household/HouseholdContext";
import { useWeather } from "../weather/WeatherContext";
import { WeatherIcon } from "../weather/WeatherDisplay";
import { useNow } from "../../lib/time";

function hourLabel(value: string) {
  const hour = Number(value.slice(11, 13));
  if (!Number.isFinite(hour)) return value;
  return `${hour % 12 || 12}${hour >= 12 ? "pm" : "am"}`;
}

/** Replaces the weather pill in the header while it's on the board. Taller cells add the next hours. */
export function WeatherWidget() {
  const { weather, state } = useWeather();
  if (!weather) {
    return (
      <section className="card weather-widget" aria-label="Weather">
        <p className="subtle">
          {state === "loading" ? "Loading the forecast…" : <>Set the household location in <NavLink to="/settings">Settings</NavLink> to see the weather.</>}
        </p>
      </section>
    );
  }
  const stale = state === "offline";
  return (
    <section className={`card weather-widget${stale ? " stale" : ""}`} aria-label={`Weather in ${weather.locationName}`}>
      <div className="weather-widget-now">
        {stale ? <CloudOff size={44} aria-hidden="true" /> : <WeatherIcon code={weather.current.weatherCode} isDay={weather.current.isDay} size={44} />}
        <strong className="weather-widget-temp">{Math.round(weather.current.temperature)}°</strong>
        <span className="weather-widget-detail">
          <span>{weather.current.condition}</span>
          <span className="subtle">H {Math.round(weather.today.high)}° · L {Math.round(weather.today.low)}°</span>
        </span>
      </div>
      {weather.insight ? <p className="weather-widget-insight">{weather.insight}</p> : null}
      <div className="weather-widget-hours" aria-label="Next hours">
        {weather.hourly.slice(0, 6).map((hour) => (
          <div key={hour.time}>
            <span>{hourLabel(hour.time)}</span>
            <WeatherIcon code={hour.weatherCode} size={20} />
            <strong>{Math.round(hour.temperature)}°</strong>
            <small className={hour.precipitationProbability >= 40 ? "wet" : undefined}>{hour.precipitationProbability}%</small>
          </div>
        ))}
      </div>
      <a className="weather-widget-source" href={weather.attribution.url} rel="noreferrer" target="_blank">{weather.attribution.label}</a>
    </section>
  );
}

/** A large clock; replaces the header clock while it's on the board. */
export function ClockWidget() {
  const { household } = useHousehold();
  const now = useNow(15_000);
  const timeZone = household?.timezone ?? "Australia/Sydney";
  const time = new Intl.DateTimeFormat("en-AU", { timeZone, hour: "numeric", minute: "2-digit" }).format(now);
  const [clock, period] = time.replace(/\s?(am|pm)$/i, (suffix) => ` ${suffix.trim().toLowerCase()}`).split(" ");
  const day = new Intl.DateTimeFormat("en-AU", { timeZone, weekday: "long", day: "numeric", month: "long" }).format(now);
  return (
    <section className="card clock-widget" aria-label="Clock">
      <time className="clock-widget-time" dateTime={now.toISOString()}>
        {clock}
        {period ? <small>{period}</small> : null}
      </time>
      <span className="clock-widget-date">{day}</span>
    </section>
  );
}
