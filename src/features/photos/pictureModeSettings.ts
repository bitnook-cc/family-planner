export interface PictureModeSettings {
  enabled: boolean;
  inactivityMinutes: number;
  slideSeconds: number;
  mediaSourceId: string;
}

export const pictureModeSettingsKey = "homebase.picture-mode.v1";
export const pictureModeSettingsEvent = "homebase:picture-mode-settings";
export const startPictureModeEvent = "homebase:start-picture-mode";

const defaults: PictureModeSettings = {
  enabled: false,
  inactivityMinutes: 5,
  slideSeconds: 20,
  mediaSourceId: "all",
};

function allowedNumber(value: unknown, options: number[], fallback: number) {
  return typeof value === "number" && options.includes(value) ? value : fallback;
}

export function getPictureModeSettings(): PictureModeSettings {
  if (typeof window === "undefined") return defaults;
  try {
    const saved = JSON.parse(window.localStorage.getItem(pictureModeSettingsKey) ?? "null") as
      | Partial<PictureModeSettings>
      | null;
    return {
      enabled: saved?.enabled === true,
      inactivityMinutes: allowedNumber(saved?.inactivityMinutes, [1, 2, 5, 10, 15, 30, 60], 5),
      slideSeconds: allowedNumber(saved?.slideSeconds, [10, 15, 20, 30, 60], 20),
      mediaSourceId: typeof saved?.mediaSourceId === "string" && saved.mediaSourceId
        ? saved.mediaSourceId
        : "all",
    };
  } catch {
    return defaults;
  }
}

export function savePictureModeSettings(settings: PictureModeSettings) {
  window.localStorage.setItem(pictureModeSettingsKey, JSON.stringify(settings));
  window.dispatchEvent(new CustomEvent(pictureModeSettingsEvent, { detail: settings }));
}

export function requestPictureMode() {
  window.dispatchEvent(new Event(startPictureModeEvent));
}
