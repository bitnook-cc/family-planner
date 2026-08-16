export type ProfileId = string;

export interface Profile {
  id: ProfileId;
  name: string;
  initial: string;
  colour: string;
  tint: string;
}

export interface PlannerEvent {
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

export const profiles: Record<string, Profile> = {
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
