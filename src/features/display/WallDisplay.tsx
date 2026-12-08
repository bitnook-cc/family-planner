import { useEffect, useState } from "react";
import { readLocal, writeLocal } from "../../lib/localCache";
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
  return <section className="panel settings-section"><h3>Wall display</h3><p>Larger touch targets and an awake screen while Homebase is visible. Applies to this browser only; no orientation lock. The device may still suspend the app or revoke keep-awake.</p>
    <button className="secondary-button" type="button" aria-pressed={enabled} onClick={() => { writeLocal(key, !enabled); window.dispatchEvent(new Event(changed)); }}>Wall mode {enabled ? "on" : "off"}</button>
    <button className="secondary-button" type="button" onClick={() => {
      if (!document.documentElement.requestFullscreen) { setMessage("Fullscreen is unavailable. Use the installed app or browser fullscreen control."); return; }
      void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => setMessage("Fullscreen is unavailable. Use the installed app or browser fullscreen control."));
    }}>Toggle fullscreen</button>
    <p role="status">{message}</p><p>Keep the display powered and check ventilation and battery health during extended use.</p>
  </section>;
}
