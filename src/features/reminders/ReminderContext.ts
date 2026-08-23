import { createContext, useContext } from "react";
import type { HouseholdReminder, ReminderInput } from "../../integrations/reminders";

export type ReminderState = "loading" | "ready" | "error";

export interface ReminderContextValue {
  state: ReminderState;
  reminders: HouseholdReminder[];
  error: string | null;
  refresh: () => Promise<void>;
  createReminder: (input: ReminderInput) => Promise<void>;
  updateReminder: (reminderId: string, input: ReminderInput) => Promise<void>;
  deleteReminder: (reminderId: string) => Promise<void>;
  acknowledgeReminder: (reminderId: string) => Promise<void>;
}

export const ReminderContext = createContext<ReminderContextValue>({
  state: "ready",
  reminders: [],
  error: null,
  refresh: async () => undefined,
  createReminder: async () => undefined,
  updateReminder: async () => undefined,
  deleteReminder: async () => undefined,
  acknowledgeReminder: async () => undefined,
});

export function useReminders() {
  return useContext(ReminderContext);
}
