/**
 * Google Calendar event colours as phones and watches render them. The API
 * identifies them by `colorId` "1"–"11"; the hex values are the current
 * Google Calendar UI colours (Lavender … Tomato), which are what people see.
 */
export const GOOGLE_EVENT_COLOURS: Readonly<Record<string, string>> = {
  "1": "#7986cb", // Lavender
  "2": "#33b679", // Sage
  "3": "#8e24aa", // Grape
  "4": "#e67c73", // Flamingo
  "5": "#f6bf26", // Banana
  "6": "#f4511e", // Tangerine
  "7": "#039be5", // Peacock
  "8": "#616161", // Graphite
  "9": "#3f51b5", // Blueberry
  "10": "#0b8043", // Basil
  "11": "#d50000", // Tomato
};

function rgb(hex: string) {
  const match = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex.trim());
  if (!match) return null;
  return match.slice(1).map((part) => Number.parseInt(part, 16)) as [number, number, number];
}

/**
 * The Google event `colorId` closest to a profile colour. Uses the "redmean"
 * weighted RGB distance, a cheap approximation of perceived difference.
 */
export function nearestGoogleEventColour(hex: string): string | null {
  const target = rgb(hex);
  if (!target) return null;
  let best: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [id, colour] of Object.entries(GOOGLE_EVENT_COLOURS)) {
    const [r, g, b] = rgb(colour)!;
    const meanRed = (target[0] + r) / 2;
    const dr = target[0] - r, dg = target[1] - g, db = target[2] - b;
    const distance = (2 + meanRed / 256) * dr * dr + 4 * dg * dg + (2 + (255 - meanRed) / 256) * db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = id;
    }
  }
  return best;
}

export interface CalendarAttendee {
  email?: string;
  displayName?: string;
  responseStatus?: string;
  organizer?: boolean;
  self?: boolean;
}

/**
 * Attendees after Homebase assigns people: guests Homebase does not manage are
 * kept, household adults are present exactly when assigned, and the calendar
 * owner is never invited to their own event.
 */
export function mergeHouseholdAttendees(
  current: CalendarAttendee[] | undefined,
  householdEmails: string[],
  assignedEmails: string[],
  organizerEmail?: string | null,
): CalendarAttendee[] {
  const lower = (value?: string | null) => value?.trim().toLowerCase() ?? "";
  const household = new Set(householdEmails.map(lower).filter(Boolean));
  const organizer = lower(organizerEmail);
  const kept = (current ?? []).filter((attendee) => {
    const email = lower(attendee.email);
    return !household.has(email) || assignedEmails.some((assigned) => lower(assigned) === email);
  });
  const present = new Set(kept.map((attendee) => lower(attendee.email)));
  for (const email of assignedEmails.map(lower)) {
    if (!email || email === organizer || present.has(email)) continue;
    kept.push({ email });
    present.add(email);
  }
  return kept;
}
