import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { readLocal, writeLocal } from "../../lib/localCache";

export type Appearance = "system" | "light" | "dark";

const key = "homebase:appearance:v1";
const changed = "homebase:appearance-change";

function readAppearance(): Appearance {
  const value = readLocal<Appearance>(key);
  return value === "light" || value === "dark" ? value : "system";
}

function useStoredAppearance() {
  const [appearance, setAppearance] = useState<Appearance>(readAppearance);
  useEffect(() => {
    const update = () => setAppearance(readAppearance());
    window.addEventListener(changed, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(changed, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return appearance;
}

/** Applies this device's light/dark preference to the document. */
export function useAppearance() {
  const appearance = useStoredAppearance();
  useEffect(() => {
    const root = document.documentElement;
    if (appearance === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", appearance);
    const dark = appearance === "dark"
      || (appearance === "system" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0f1312" : "#f4f4f1");
  }, [appearance]);
}

const options: Array<{ value: Appearance; label: string; icon: typeof Sun }> = [
  { value: "system", label: "Automatic", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

export function AppearanceSettings() {
  const appearance = useStoredAppearance();
  return (
    <section className="panel settings-section" aria-labelledby="appearance-title">
      <div className="settings-section-heading">
        <span><Sun size={21} aria-hidden="true" /></span>
        <div>
          <h3 id="appearance-title">Appearance</h3>
        </div>
      </div>
      <p>Automatic follows this device’s light or dark setting. Dark is easier on the eyes for a wall display at night.</p>
      <div className="segmented" role="group" aria-label="Appearance">
        {options.map(({ value, label, icon: Icon }) => (
          <button
            aria-pressed={appearance === value}
            key={value}
            onClick={() => {
              writeLocal(key, value);
              window.dispatchEvent(new Event(changed));
            }}
            type="button"
          >
            <Icon size={16} aria-hidden="true" />{label}
          </button>
        ))}
      </div>
    </section>
  );
}
