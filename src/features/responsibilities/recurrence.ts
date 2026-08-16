export type Recurrence = "none" | "daily" | "weekdays" | "weekly";

function utcDate(value: string) {
  return new Date(`${value}T00:00:00Z`);
}

export function isScheduledOn(
  recurrence: Recurrence,
  startsOn: string,
  date: string,
) {
  if (date < startsOn) return false;
  if (recurrence === "none") return date === startsOn;
  if (recurrence === "daily") return true;
  const weekday = utcDate(date).getUTCDay();
  if (recurrence === "weekdays") return weekday >= 1 && weekday <= 5;
  return weekday === utcDate(startsOn).getUTCDay();
}

export function occurrenceDate(
  recurrence: Recurrence,
  startsOn: string,
  today: string,
) {
  return recurrence === "none" ? startsOn : today;
}

export function recurrenceLabel(recurrence: Recurrence) {
  if (recurrence === "daily") return "Every day";
  if (recurrence === "weekdays") return "Weekdays";
  if (recurrence === "weekly") return "Every week";
  return "One-off";
}
