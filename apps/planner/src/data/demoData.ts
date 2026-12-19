// Sample calendar and weather data for demo mode (no Supabase configured).
// Unit tests run in demo mode too, so they opt out to keep their own fixtures.
import type { GoogleCalendarEvent } from "../integrations/googleCalendar";
import type { WeatherSnapshot } from "../integrations/weather";
import type { CalendarReplicaSnapshot } from "../features/calendar/CalendarReplicaContext";
import { addDateDays, zonedInstant, zonedParts } from "../lib/time";

export const demoDataEnabled = import.meta.env.MODE !== "test";

interface DemoEvent {
  day: number;
  title: string;
  start?: string;
  end?: string;
  allDayLength?: number;
  profiles?: string[];
  location?: string;
}

const fixedEvents: DemoEvent[] = [
  { day: 0, title: "Grandma visiting", allDayLength: 3 },
  { day: 1, title: "Gym", start: "06:30", end: "07:30", profiles: ["martin"] },
  { day: 1, title: "Parent–teacher meeting", start: "09:30", end: "10:15", profiles: ["anna", "martin"], location: "Bondi Public School" },
  { day: 1, title: "Piano lesson", start: "16:00", end: "16:45", profiles: ["max"] },
  { day: 2, title: "Swimming", start: "15:30", end: "16:30", profiles: ["max"], location: "Bondi Icebergs" },
  { day: 2, title: "Book club", start: "19:30", end: "21:00", profiles: ["anna"] },
  { day: 3, title: "Bin night", allDayLength: 1 },
  { day: 3, title: "Dentist", start: "11:00", end: "11:45", profiles: ["max", "anna"], location: "Bondi Junction" },
  { day: 4, title: "Football training", start: "17:00", end: "18:15", profiles: ["max", "martin"] },
  { day: 5, title: "Birthday party – Leo", start: "13:00", end: "15:00", profiles: ["max"] },
  { day: 5, title: "Dinner with the Parkers", start: "18:30", end: "21:30" },
  { day: -1, title: "Haircut", start: "10:00", end: "10:45", profiles: ["anna"] },
  { day: -2, title: "Swimming", start: "15:30", end: "16:30", profiles: ["max"] },
  { day: 8, title: "School concert", start: "18:00", end: "19:30", location: "Bondi Public School" },
  { day: 12, title: "Holiday camp", allDayLength: 4, profiles: ["max"] },
];

// Today's events are placed around the current hour so "Next up" always has content.
const relativeToday: Array<{ offset: number; minutes: number; title: string; profiles?: string[]; location?: string }> = [
  { offset: -6, minutes: 60, title: "School run", profiles: ["anna", "max"], location: "Bondi Public School" },
  { offset: -4, minutes: 45, title: "Team call", profiles: ["martin"] },
  { offset: -4, minutes: 60, title: "Grocery pickup", profiles: ["anna"] },
  { offset: -2, minutes: 60, title: "Swimming lesson", profiles: ["max"], location: "Bondi Icebergs" },
  { offset: 1, minutes: 60, title: "Football training", profiles: ["martin", "max"], location: "Waverley Oval" },
  { offset: 3, minutes: 90, title: "Family dinner" },
];

function time(hour: number, minute = 0) {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function demoCalendarSnapshot(householdId: string, timeZone: string, now = new Date()): CalendarReplicaSnapshot {
  const today = zonedParts(now, timeZone).date;
  const hour = Number(zonedParts(now, timeZone).time.slice(0, 2));
  const events: GoogleCalendarEvent[] = [];
  const shared = (profiles?: string[]) => profiles?.length
    ? { extendedProperties: { shared: { familyPlannerProfileIds: JSON.stringify(profiles) } } }
    : {};
  const base = { calendarId: "demo", calendarSummary: "Family", accessRole: "owner" };

  fixedEvents.forEach((item, index) => {
    const date = addDateDays(today, item.day);
    if (item.allDayLength) {
      events.push({
        ...base, id: `demo-${index}`, summary: item.title, ...shared(item.profiles),
        start: { date }, end: { date: addDateDays(date, item.allDayLength) },
      });
      return;
    }
    events.push({
      ...base, id: `demo-${index}`, summary: item.title, location: item.location, ...shared(item.profiles),
      start: { dateTime: zonedInstant(date, item.start!, timeZone).toISOString() },
      end: { dateTime: zonedInstant(date, item.end!, timeZone).toISOString() },
    });
  });

  relativeToday.forEach((item, index) => {
    const startHour = hour + item.offset;
    if (startHour < 6 || startHour > 22) return;
    const endMinutes = startHour * 60 + item.minutes;
    events.push({
      ...base, id: `demo-today-${index}`, summary: item.title, location: item.location, ...shared(item.profiles),
      start: { dateTime: zonedInstant(today, time(startHour), timeZone).toISOString() },
      end: { dateTime: zonedInstant(today, time(Math.min(23, Math.floor(endMinutes / 60)), endMinutes >= 24 * 60 ? 59 : endMinutes % 60), timeZone).toISOString() },
    });
  });

  const syncedAt = now.toISOString();
  return {
    version: 1,
    householdId,
    calendarId: "demo",
    syncedAt,
    windows: [{
      timeMin: zonedInstant(addDateDays(today, -120), "00:00", timeZone).toISOString(),
      timeMax: zonedInstant(addDateDays(today, 120), "00:00", timeZone).toISOString(),
      timeZone,
      events,
      syncedAt,
    }],
  };
}

export function demoWeather(timeZone: string, now = new Date()): WeatherSnapshot {
  const today = zonedParts(now, timeZone).date;
  const hour = Number(zonedParts(now, timeZone).time.slice(0, 2));
  const temps = [22, 23, 24, 24, 23, 22, 21, 20];
  return {
    locationName: "Bondi, NSW",
    latitude: -33.89,
    longitude: 151.27,
    timeZone,
    updatedAt: now.toISOString(),
    current: { temperature: 23, apparentTemperature: 24, condition: "Partly cloudy", weatherCode: 2, isDay: hour >= 6 && hour < 20, windSpeed: 14 },
    today: { date: today, high: 26, low: 18, precipitationProbability: 20, condition: "Partly cloudy", weatherCode: 2 },
    hourly: temps.map((temperature, index) => {
      const h = (hour + index + 1) % 24;
      return {
        time: `${today}T${time(h)}`,
        temperature,
        precipitationProbability: index > 4 ? 40 : 10,
        condition: index > 4 ? "Showers" : "Partly cloudy",
        weatherCode: index > 4 ? 61 : 2,
      };
    }),
    daily: [1, 2, 3].map((offset, index) => ({
      date: addDateDays(today, offset),
      high: 25 - index,
      low: 17,
      precipitationProbability: 30,
      condition: "Partly cloudy",
      weatherCode: 2,
    })),
    insight: null,
    attribution: { label: "Demo data", url: "https://open-meteo.com/" },
  };
}
