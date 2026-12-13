import { CloudOff, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useHousehold } from "../household/HouseholdContext";
import { useWeather } from "../weather/WeatherContext";
import { WeatherIcon } from "../weather/WeatherDisplay";
import { useNow } from "../../lib/time";

function useOnline() {
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

/**
 * Household clock, current weather and an offline marker. The Today board can
 * hide the clock or weather while it shows them as widgets.
 */
export function StatusCluster({ large = false, hideWeather = false, hideClock = false }: { large?: boolean; hideWeather?: boolean; hideClock?: boolean }) {
  const { household } = useHousehold();
  const { weather, state } = useWeather();
  const online = useOnline();
  const now = useNow(15_000);
  const timeZone = household?.timezone ?? "Australia/Sydney";
  const time = new Intl.DateTimeFormat("en-AU", { timeZone, hour: "numeric", minute: "2-digit" })
    .format(now)
    .replace(/\s?(am|pm)$/i, (suffix) => ` ${suffix.trim().toLowerCase()}`);
  const [clock, period] = time.split(" ");

  return (
    <div className={`status-cluster${large ? " large" : ""}`}>
      {!online ? (
        <span className="status-offline" title="Offline. Showing saved information.">
          <WifiOff size={16} aria-hidden="true" />
          <span>Offline</span>
        </span>
      ) : null}
      {weather && !hideWeather ? (
        <span
          role="img"
          aria-label={`${Math.round(weather.current.temperature)} degrees, ${weather.current.condition}. High ${Math.round(weather.today.high)}, low ${Math.round(weather.today.low)}.`}
          className={`status-weather${state === "offline" ? " stale" : ""}`}
        >
          {state === "offline" ? <CloudOff size={large ? 26 : 20} aria-hidden="true" /> : (
            <WeatherIcon code={weather.current.weatherCode} isDay={weather.current.isDay} size={large ? 26 : 20} />
          )}
          <span className="status-temp">{Math.round(weather.current.temperature)}°</span>
          {large ? (
            <span className="status-range">
              {Math.round(weather.today.high)}° / {Math.round(weather.today.low)}°
            </span>
          ) : null}
        </span>
      ) : null}
      {hideClock ? null : <time className="status-clock" dateTime={now.toISOString()} aria-label={`Current time ${time}`}>
        {clock}
        {period ? <small>{period}</small> : null}
      </time>}
    </div>
  );
}
