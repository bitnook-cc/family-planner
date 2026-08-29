import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getPictureModeSettings,
  pictureModeSettingsEvent,
  pictureModeSettingsKey,
  savePictureModeSettings,
} from "./pictureModeSettings";

describe("picture mode device settings", () => {
  beforeEach(() => localStorage.clear());

  it("starts disabled with wall-friendly timing defaults", () => {
    expect(getPictureModeSettings()).toEqual({
      enabled: false,
      inactivityMinutes: 5,
      slideSeconds: 20,
      mediaSourceId: "all",
    });
  });

  it("persists settings locally and notifies the active display", () => {
    const listener = vi.fn();
    window.addEventListener(pictureModeSettingsEvent, listener);

    savePictureModeSettings({
      enabled: true,
      inactivityMinutes: 10,
      slideSeconds: 30,
      mediaSourceId: "album-1",
    });

    expect(getPictureModeSettings()).toEqual({
      enabled: true,
      inactivityMinutes: 10,
      slideSeconds: 30,
      mediaSourceId: "album-1",
    });
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener(pictureModeSettingsEvent, listener);
  });

  it("falls back safely when stored timing values are unsupported", () => {
    localStorage.setItem(pictureModeSettingsKey, JSON.stringify({
      enabled: true,
      inactivityMinutes: 0,
      slideSeconds: 2,
      mediaSourceId: "",
    }));

    expect(getPictureModeSettings()).toEqual({
      enabled: true,
      inactivityMinutes: 5,
      slideSeconds: 20,
      mediaSourceId: "all",
    });
  });
});
