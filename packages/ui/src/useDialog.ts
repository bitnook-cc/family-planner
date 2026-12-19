import { useEffect, useRef } from "react";
const inertCounts = new WeakMap<HTMLElement, { count: number; previous: boolean }>();

// Focus trapping and restoration are shared by every editor and quick capture.
export function useDialog(onClose: () => void, busy = false, enabled = true) {
  const ref = useRef<HTMLElement>(null);
  const state = useRef({ onClose, busy });
  useEffect(() => { state.current = { onClose, busy }; }, [onClose, busy]);
  useEffect(() => {
    if (!enabled) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    if (!dialog) return;
    const backdrop = dialog.closest(".event-dialog-backdrop");
    const siblings = backdrop?.parentElement === document.body
      ? [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== backdrop && !["SCRIPT", "STYLE"].includes(el.tagName)) : [];
    for (const el of siblings) { const entry = inertCounts.get(el) ?? { count: 0, previous: el.inert }; entry.count += 1; inertCounts.set(el, entry); el.inert = true; }
    const elements = () => [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')].filter((el) => !el.hidden && el.getAttribute("aria-hidden") !== "true");
    (dialog.querySelector<HTMLElement>("input:not([type=checkbox]), textarea") ?? elements()[0])?.focus();
    const key = (event: KeyboardEvent) => {
      const dialogs = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')];
      const top = document.querySelector('[role="alertdialog"][aria-modal="true"]') ?? dialogs.at(-1);
      if (top !== dialog) return;
      if (event.key === "Escape" && !state.current.busy) { event.preventDefault(); event.stopImmediatePropagation(); state.current.onClose(); }
      if (event.key !== "Tab") return;
      const items = elements();
      const first = items[0], last = items.at(-1);
      if (!first) { event.preventDefault(); dialog.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      for (const el of siblings) { const entry = inertCounts.get(el); if (entry && --entry.count === 0) { el.inert = entry.previous; inertCounts.delete(el); } }
      if (previous?.isConnected) previous.focus();
    };
  }, [enabled]);
  return ref;
}
