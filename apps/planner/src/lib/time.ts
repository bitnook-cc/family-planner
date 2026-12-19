import { useEffect, useState } from "react";

export function zonedParts(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}:${part("second")}` };
}

export function addDateDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// Round-trip candidate offsets to reject nonexistent local times at DST changes.
// When a clock repeats, the earlier occurrence is selected consistently.
export function zonedInstant(date: string, time: string, timeZone: string) {
  const local = `${date}T${time.length === 5 ? `${time}:00` : time}`;
  const naive = Date.parse(`${local}Z`);
  if (!Number.isFinite(naive)) throw new Error("Enter a valid date and time.");
  const offsets = new Set<number>();
  for (const delta of [-86400000, 0, 86400000]) {
    const probe = new Date(naive + delta);
    const parts = zonedParts(probe, timeZone);
    offsets.add(Date.parse(`${parts.date}T${parts.time}Z`) - probe.getTime());
  }
  const candidates = [...offsets].map((offset) => new Date(naive - offset))
    .filter((candidate) => {
      const parts = zonedParts(candidate, timeZone);
      return `${parts.date}T${parts.time}` === local;
    }).sort((a, b) => a.getTime() - b.getTime());
  if (!candidates.length) throw new Error("This local time does not exist because the clocks change. Choose another time.");
  return candidates[0];
}

export function useNow(interval = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, interval);
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", tick); };
  }, [interval]);
  return now;
}
