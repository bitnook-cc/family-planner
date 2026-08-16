export type ProfileId = "martin" | "anna" | "max" | "family";

export interface Profile {
  id: ProfileId;
  name: string;
  initial: string;
  colour: string;
  tint: string;
}

export interface PlannerEvent {
  id: string;
  title: string;
  date: string;
  start: string;
  end: string;
  location?: string;
  profiles: ProfileId[];
}

export interface TaskItem {
  id: string;
  title: string;
  timing: string;
  profiles: ProfileId[];
  completed: boolean;
}

export interface ChecklistItem {
  id: string;
  title: string;
  profiles: ProfileId[];
  completed: boolean;
}

export interface ShoppingItem {
  id: string;
  title: string;
  detail?: string;
  category: string;
  completed: boolean;
}

export const profiles: Record<ProfileId, Profile> = {
  martin: {
    id: "martin",
    name: "Martin",
    initial: "M",
    colour: "#2f776e",
    tint: "#dceee9",
  },
  anna: {
    id: "anna",
    name: "Anna",
    initial: "A",
    colour: "#bb684c",
    tint: "#f7e3da",
  },
  max: {
    id: "max",
    name: "Max",
    initial: "M",
    colour: "#705a9f",
    tint: "#e9e3f4",
  },
  family: {
    id: "family",
    name: "Family",
    initial: "F",
    colour: "#8a6929",
    tint: "#f5ead0",
  },
};

export const events: PlannerEvent[] = [
  {
    id: "school-dropoff",
    title: "School drop-off",
    date: "2026-08-17",
    start: "8:30 am",
    end: "9:00 am",
    location: "Northside Primary",
    profiles: ["anna", "max"],
  },
  {
    id: "design-review",
    title: "Design review",
    date: "2026-08-17",
    start: "10:00 am",
    end: "11:00 am",
    location: "Video call",
    profiles: ["martin"],
  },
  {
    id: "soccer",
    title: "Soccer training",
    date: "2026-08-17",
    start: "3:30 pm",
    end: "4:45 pm",
    location: "Riverside Oval",
    profiles: ["max"],
  },
  {
    id: "dinner",
    title: "Dinner at Nan's",
    date: "2026-08-17",
    start: "6:30 pm",
    end: "8:00 pm",
    location: "12 Park Street",
    profiles: ["family"],
  },
];

export const calendarEvents: PlannerEvent[] = [
  ...events,
  {
    id: "dentist",
    title: "Dentist",
    date: "2026-08-18",
    start: "9:30 am",
    end: "10:15 am",
    location: "High Street Dental",
    profiles: ["anna", "max"],
  },
  {
    id: "groceries",
    title: "Grocery run",
    date: "2026-08-18",
    start: "4:00 pm",
    end: "5:00 pm",
    location: "Village Market",
    profiles: ["anna"],
  },
  {
    id: "planning",
    title: "Project planning",
    date: "2026-08-19",
    start: "9:00 am",
    end: "10:30 am",
    location: "Video call",
    profiles: ["martin"],
  },
  {
    id: "piano",
    title: "Piano lesson",
    date: "2026-08-19",
    start: "4:30 pm",
    end: "5:15 pm",
    location: "Music room",
    profiles: ["max"],
  },
  {
    id: "parent-teacher",
    title: "Parent-teacher meeting",
    date: "2026-08-20",
    start: "3:45 pm",
    end: "4:30 pm",
    location: "Northside Primary",
    profiles: ["martin", "anna", "max"],
  },
  {
    id: "book-club",
    title: "Book club",
    date: "2026-08-20",
    start: "7:00 pm",
    end: "8:30 pm",
    location: "Community Library",
    profiles: ["anna"],
  },
  {
    id: "assembly",
    title: "School assembly",
    date: "2026-08-21",
    start: "9:00 am",
    end: "10:00 am",
    location: "Northside Primary",
    profiles: ["max"],
  },
  {
    id: "movie-night",
    title: "Family movie night",
    date: "2026-08-21",
    start: "6:30 pm",
    end: "8:30 pm",
    profiles: ["family"],
  },
  {
    id: "swimming",
    title: "Swimming lesson",
    date: "2026-08-22",
    start: "8:00 am",
    end: "9:00 am",
    location: "Aquatic Centre",
    profiles: ["max"],
  },
  {
    id: "saturday-lunch",
    title: "Lunch with friends",
    date: "2026-08-22",
    start: "12:30 pm",
    end: "2:00 pm",
    location: "The Courtyard",
    profiles: ["family"],
  },
  {
    id: "park-run",
    title: "Park run",
    date: "2026-08-23",
    start: "8:00 am",
    end: "9:00 am",
    location: "Riverside Park",
    profiles: ["family"],
  },
];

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

export const initialChecklist: ChecklistItem[] = [
  { id: "bag", title: "School bag", profiles: ["max"], completed: true },
  { id: "lunch", title: "Lunch box", profiles: ["max"], completed: true },
  { id: "bottle", title: "Water bottle", profiles: ["max"], completed: false },
  { id: "book", title: "Library book", profiles: ["max"], completed: false },
];

export const initialShopping: ShoppingItem[] = [
  { id: "milk", title: "Milk", detail: "2 litres", category: "Dairy", completed: false },
  { id: "bananas", title: "Bananas", detail: "6", category: "Produce", completed: false },
  { id: "bread", title: "Sourdough", category: "Bakery", completed: false },
  { id: "coffee", title: "Coffee beans", detail: "500 g", category: "Pantry", completed: true },
];
