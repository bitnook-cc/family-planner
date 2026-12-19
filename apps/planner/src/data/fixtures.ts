import type { ShoppingItem } from "../integrations/shopping";
import type { GoogleCalendarEvent } from "../integrations/googleCalendar";
import type { MonthlyMode, Recurrence } from "../features/responsibilities/recurrence";

export type ProfileId = string;

export interface Profile {
  id: ProfileId;
  name: string;
  initial: string;
  colour: string;
  tint: string;
}

export interface PlannerEvent {
  sourceEvent?: GoogleCalendarEvent;
  id: string;
  sourceId?: string;
  title: string;
  date: string;
  start: string;
  end: string;
  location?: string;
  profiles: ProfileId[];
  allDay?: boolean;
  htmlLink?: string;
  startDateTime?: string;
  endDateTime?: string;
  colour?: string;
  multiDayIndex?: number;
  multiDayTotal?: number;
}

export interface TaskItem {
  id: string;
  title: string;
  timing: string;
  profiles: ProfileId[];
  completed: boolean;
}

export interface TaskSubtaskFixture {
  id: string;
  title: string;
  profiles: ProfileId[];
  completed: boolean;
}

export const profiles: Record<string, Profile> = {
  martin: {
    id: "martin",
    name: "Martin",
    initial: "M",
    colour: "#2f8cf0",
    tint: "#e3f0fe",
  },
  anna: {
    id: "anna",
    name: "Anna",
    initial: "A",
    colour: "#ff6a4d",
    tint: "#ffe9e4",
  },
  max: {
    id: "max",
    name: "Max",
    initial: "M",
    colour: "#8b5cf6",
    tint: "#efe8fe",
  },
  family: {
    id: "family",
    name: "Family",
    initial: "F",
    colour: "#64748b",
    tint: "#eef1f5",
  },
};

export const initialTasks: TaskItem[] = [
  {
    id: "bins",
    title: "Take bins out",
    timing: "Before 7:00 pm",
    profiles: ["martin"],
    completed: false,
  },
  {
    id: "library-book",
    title: "Pack library book",
    timing: "Before school",
    profiles: ["max"],
    completed: false,
  },
  {
    id: "prescription",
    title: "Pick up prescription",
    timing: "On the way home",
    profiles: ["anna"],
    completed: true,
  },
  {
    id: "plants",
    title: "Water the herbs",
    timing: "Any time today",
    profiles: [],
    completed: false,
  },
];

export const initialRoutineSubtasks: TaskSubtaskFixture[] = [
  { id: "bag", title: "School bag", profiles: ["max"], completed: true },
  { id: "lunch", title: "Lunch box", profiles: ["max"], completed: true },
  { id: "bottle", title: "Water bottle", profiles: ["max"], completed: false },
  { id: "book", title: "Library book", profiles: ["max"], completed: false },
];

/** Demo repeating tasks; dates are offsets from today so the demo stays current. */
export interface RecurringTaskFixture {
  id: string;
  title: string;
  recurrence: Recurrence;
  weekdays?: number[];
  monthly?: MonthlyMode;
  intervalDays?: number;
  startOffsetDays: number;
  dueTime?: string;
  alert?: boolean;
  rotate?: boolean;
  profiles: ProfileId[];
}

export const initialRecurringTasks: RecurringTaskFixture[] = [
  { id: "piano", title: "Piano practice", recurrence: "weekly", weekdays: [1, 3, 5], startOffsetDays: -14, dueTime: "16:30", profiles: ["max"] },
  { id: "school-fees", title: "Pay school fees", recurrence: "monthly", monthly: "date", startOffsetDays: -20, profiles: ["martin"] },
  { id: "dishwasher", title: "Empty the dishwasher", recurrence: "daily", startOffsetDays: -4, dueTime: "07:30", rotate: true, profiles: ["martin", "anna", "max"] },
  { id: "sheets", title: "Change the sheets", recurrence: "after_completion", intervalDays: 10, startOffsetDays: 3, profiles: [] },
  { id: "dentist", title: "Leave for the dentist", recurrence: "none", startOffsetDays: 1, dueTime: "15:15", alert: true, profiles: ["anna", "max"] },
];

export const initialShopping: ShoppingItem[] = [
  {
    id: "milk", title: "Milk", quantity: 2, unit: "litres", category: "Dairy",
    note: null, completed: false, completedAt: null, createdAt: "2026-08-16T08:00:00.000Z",
  },
  {
    id: "bananas", title: "Bananas", quantity: 6, unit: null, category: "Produce",
    note: null, completed: false, completedAt: null, createdAt: "2026-08-16T08:01:00.000Z",
  },
  {
    id: "bread", title: "Sourdough", quantity: null, unit: null, category: "Bakery",
    note: null, completed: false, completedAt: null, createdAt: "2026-08-16T08:02:00.000Z",
  },
  {
    id: "coffee", title: "Coffee beans", quantity: 500, unit: "g", category: "Pantry",
    note: null, completed: true, completedAt: "2026-08-16T09:00:00.000Z",
    createdAt: "2026-08-16T08:03:00.000Z",
  },
];
