import { useSyncExternalStore } from "react";

/**
 * Phones get their own shell: four tabs with Add in the middle, and a Today
 * that is a simple scrolling list instead of the wall board. Portrait phones
 * and phones turned sideways both count.
 */
export const phoneQuery = "(max-width: 599px), (orientation: landscape) and (max-height: 480px)";

function media() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(phoneQuery) : null;
}

function subscribe(onChange: () => void) {
  const list = media();
  list?.addEventListener?.("change", onChange);
  return () => list?.removeEventListener?.("change", onChange);
}

export function usePhoneLayout() {
  return useSyncExternalStore(subscribe, () => media()?.matches ?? false, () => false);
}
