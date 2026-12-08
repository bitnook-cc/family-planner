import { useEffect, useState } from "react";
import { Maximize, MonitorSmartphone } from "lucide-react";
import { readLocal, writeLocal } from "../../lib/localCache";
import { SettingsCard, SettingsStatus } from "../settings/SettingsCard";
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
  // Stay out of the way while everything works; only surface keep-awake problems.
  if (!enabled || !message || message === "Screen staying awake") return null;
  return <div className="wall-display-status"><span role="status">{message}</span><button className="btn btn-secondary" type="button" onClick={() => setRetry((n) => n + 1)}>Retry</button></div>;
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
