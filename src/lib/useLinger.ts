import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Keeps just-toggled items in place briefly so a list does not jump under the
 * user's finger. Call `hold(id)` when an item changes state; `isHeld(id)` stays
 * true for `duration` milliseconds.
 */
export function useLinger(duration = 1400) {
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const timers = useRef(new Map<string, number>());

  const hold = useCallback((id: string) => {
    window.clearTimeout(timers.current.get(id));
    setHeld((current) => new Set(current).add(id));
    timers.current.set(id, window.setTimeout(() => {
      timers.current.delete(id);
      setHeld((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }, duration));
  }, [duration]);

  useEffect(() => {
    const active = timers.current;
    return () => active.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const isHeld = useCallback((id: string) => held.has(id), [held]);
  return { hold, isHeld };
}
