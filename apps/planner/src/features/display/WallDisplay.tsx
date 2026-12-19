import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize, MonitorSmartphone } from "lucide-react";
import { readLocal, writeLocal } from "../../lib/localCache";
import { addDateDays, useNow, zonedInstant, zonedParts } from "../../lib/time";
import { useGoogleCalendarEvents } from "../calendar/calendarEvents";
import { useHousehold } from "../household/HouseholdContext";
import { SettingsCard, SettingsStatus } from "../settings/SettingsCard";
import { useWeather } from "../weather/WeatherContext";
import { WeatherIcon } from "../weather/WeatherDisplay";
import { driftOffset, inNightWindow, nightWakeMs, pastMidnight, saveNightMode, useNightModeSettings } from "./nightMode";
import type { NightModeSettings, NightStyle } from "./nightMode";
const key = "homebase:wall-mode:v1";
const changed = "homebase:wall-mode-change";
function useWallMode() {
  const [enabled, setEnabled] = useState(() => readLocal<boolean>(key) === true);
  useEffect(() => {
    const update = () => setEnabled(readLocal<boolean>(key) === true);
    window.addEventListener(changed, update); window.addEventListener("storage", update);
    return () => { window.removeEventListener(changed, update); window.removeEventListener("storage", update); };
  }, []);
  return enabled;
}
export function WallDisplay() {
  const enabled = useWallMode();
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    document.documentElement.classList.toggle("wall-mode", enabled);
    if (!enabled) return;
    let active = true;
    let lock: WakeLockSentinel | null = null;
    let requesting = false;
    const acquire = async () => {
      if (!active || lock || requesting || document.visibilityState !== "visible") return;
      if (!("wakeLock" in navigator)) { setMessage("Keep-awake is unsupported. Use this device’s display settings."); return; }
      requesting = true;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (!active) { await next.release(); return; }
        lock = next; setMessage("Screen staying awake");
        next.addEventListener("release", () => { lock = null; if (active) setMessage("Keep-awake paused by the device. Tap Retry to resume."); });
      } catch { if (active) setMessage("Keep-awake unavailable. Check power saving, then retry."); }
      finally { requesting = false; }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => { active = false; document.documentElement.classList.remove("wall-mode"); document.removeEventListener("visibilitychange", acquire); void lock?.release(); };
  }, [enabled, retry]);
  if (!enabled) return null;
  // Stay out of the way while everything works; only surface keep-awake problems.
  const problem = message && message !== "Screen staying awake";
  return (
    <>
      <NightMode />
      {problem ? <div className="wall-display-status"><span role="status">{message}</span><button className="btn btn-secondary" type="button" onClick={() => setRetry((n) => n + 1)}>Retry</button></div> : null}
    </>
  );
}

/**
 * Night mode: dims the wall display (or swaps it for a quiet clock) between the
 * set hours. Any tap wakes the normal screen for two minutes. The overlay sits
 * below dialogs and due alerts so a chime still shows full brightness.
 */
function NightMode() {
  const settings = useNightModeSettings();
  const { household } = useHousehold();
  const timezone = household?.timezone ?? "Australia/Sydney";
  const clock = useNow(15_000);
  const { date, time } = zonedParts(clock, timezone);
  const hhmm = time.slice(0, 5);
  const inWindow = settings.enabled && inNightWindow(hhmm, settings.start, settings.end);
  const [wakeUntil, setWakeUntil] = useState(0);
  const awake = clock.getTime() < wakeUntil;
  const active = inWindow && !awake;
  const dim = active && settings.style === "dim";

  // While woken at night, keep it awake as long as someone is using it.
  useEffect(() => {
    if (!inWindow || active) return;
    const extend = () => setWakeUntil(Date.now() + nightWakeMs);
    window.addEventListener("pointerdown", extend);
    window.addEventListener("keydown", extend);
    return () => { window.removeEventListener("pointerdown", extend); window.removeEventListener("keydown", extend); };
  }, [active, inWindow]);

  useEffect(() => {
    if (!active) return;
    const wake = () => setWakeUntil(Date.now() + nightWakeMs);
    window.addEventListener("keydown", wake);
    return () => window.removeEventListener("keydown", wake);
  }, [active]);

  useEffect(() => {
    if (!dim) return;
    const root = document.documentElement;
    const previous = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "dark");
    root.classList.add("night-dim");
    return () => {
      root.classList.remove("night-dim");
      if (previous === null) root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", previous);
    };
  }, [dim]);

  if (!active) return null;
  const wake = () => setWakeUntil(Date.now() + nightWakeMs);
  return createPortal(
    settings.style === "clock"
      ? <NightClock date={date} onWake={wake} settings={settings} time={hhmm} timezone={timezone} now={clock} />
      : <button aria-label="Night mode. Tap to wake the screen" className="night-overlay night-dim-overlay" onClick={wake} type="button" />,
    document.body,
  );
}

function NightClock({ date, time, now, timezone, settings, onWake }: {
  date: string;
  time: string;
  now: Date;
  timezone: string;
  settings: NightModeSettings;
  onWake: () => void;
}) {
  const morning = pastMidnight(time, settings.start, settings.end) ? date : addDateDays(date, 1);
  const { events } = useGoogleCalendarEvents(
    zonedInstant(morning, "00:00", timezone),
    zonedInstant(addDateDays(morning, 1), "00:00", timezone),
  );
  const { weather } = useWeather();
  const first = events
    .filter((event) => !event.allDay)
    .sort((left, right) => (left.startDateTime ?? left.start).localeCompare(right.startDateTime ?? right.start))[0];
  const forecast = weather ? weather.daily.find((day) => day.date === morning) ?? null : null;
  const [hours, minutes] = time.split(":").map(Number);
  const drift = driftOffset(hours * 60 + minutes);
  const clockLabel = new Intl.DateTimeFormat("en-AU", { timeZone: timezone, hour: "numeric", minute: "2-digit" }).format(now);
  const dayLabel = new Intl.DateTimeFormat("en-AU", { timeZone: timezone, weekday: "long", day: "numeric", month: "long" }).format(now);
  const when = morning === date ? "This morning" : "Tomorrow";
  return (
    <button aria-label={`${clockLabel}. Tap to wake the screen`} className="night-overlay night-clock" onClick={onWake} type="button">
      <span
        className="night-clock-content"
        style={{ transform: `translate(calc(${drift.x} * var(--night-drift-x)), calc(${drift.y} * var(--night-drift-y)))` }}
      >
        <span className="night-clock-time">{clockLabel}</span>
        <span className="night-clock-date">{dayLabel}</span>
        {first || forecast ? (
          <span className="night-clock-next">
            {forecast ? <span className="night-clock-weather"><WeatherIcon code={forecast.weatherCode} size={22} />{Math.round(forecast.high)}°</span> : null}
            {first ? <span>{when} · {first.start} {first.title}</span> : null}
          </span>
        ) : null}
      </span>
    </button>
  );
}

const nightStyles: Array<{ value: NightStyle; label: string }> = [
  { value: "dim", label: "Dim" },
  { value: "clock", label: "Clock" },
];

function NightModeSettingsRows() {
  const settings = useNightModeSettings();
  const update = (patch: Partial<NightModeSettings>) => saveNightMode({ ...settings, ...patch });
  return (
    <div className="night-settings">
      <div className="setting-row">
        <div className="setting-row-text">
          <strong id="night-mode-label">Night mode</strong>
          <small>{settings.style === "clock" ? "A quiet clock" : "Dark and dimmed"}; tap to wake for 2 minutes</small>
        </div>
        <button
          aria-checked={settings.enabled}
          aria-labelledby="night-mode-label"
          className="switch"
          onClick={() => update({ enabled: !settings.enabled })}
          role="switch"
          type="button"
        />
      </div>
      {settings.enabled ? (
        <>
          <div className="night-times">
            <label className="field">
              <span>From</span>
              <input onChange={(event) => { if (event.target.value) update({ start: event.target.value }); }} type="time" value={settings.start} />
            </label>
            <label className="field">
              <span>Until</span>
              <input onChange={(event) => { if (event.target.value) update({ end: event.target.value }); }} type="time" value={settings.end} />
            </label>
          </div>
          <div className="segmented" role="group" aria-label="Night mode style">
            {nightStyles.map((option) => (
              <button aria-pressed={settings.style === option.value} key={option.value} onClick={() => update({ style: option.value })} type="button">
                {option.label}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
export function WallDisplaySettings() {
  const enabled = useWallMode();
  const [message, setMessage] = useState("");
  return (
    <SettingsCard
      className="wall-settings"
      description="Larger touch targets, and the screen stays awake while Homebase is open."
      icon={<MonitorSmartphone size={20} />}
      title="Wall display"
      titleId="wall-display-title"
    >
      <div className="setting-row">
        <div className="setting-row-text">
          <strong>Wall mode</strong>
          <small>Applies to this browser only</small>
        </div>
        <button
          aria-pressed={enabled}
          className="switch"
          onClick={() => { writeLocal(key, !enabled); window.dispatchEvent(new Event(changed)); }}
          type="button"
        >
          <span className="visually-hidden">Wall mode {enabled ? "on" : "off"}</span>
        </button>
      </div>
      {enabled ? <NightModeSettingsRows /> : null}
      <div className="settings-actions">
        <button className="btn btn-secondary" type="button" onClick={() => {
          setMessage("");
          if (!document.documentElement.requestFullscreen) { setMessage("Fullscreen is unavailable. Use the installed app or browser fullscreen control."); return; }
          void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => setMessage("Fullscreen is unavailable. Use the installed app or browser fullscreen control."));
        }}><Maximize size={17} aria-hidden="true" />Toggle full screen</button>
      </div>
      <SettingsStatus message={message || null} />
    </SettingsCard>
  );
}
