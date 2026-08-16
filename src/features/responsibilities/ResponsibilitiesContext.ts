import { createContext, useContext } from "react";
import type {
  ChecklistInput,
  ChecklistItemInput,
  ResponsibilityTask,
  RoutineChecklist,
  TaskInput,
} from "../../integrations/responsibilities";

export type ResponsibilitiesState = "loading" | "ready" | "error";

export interface ResponsibilitiesContextValue {
  state: ResponsibilitiesState;
  tasks: ResponsibilityTask[];
  checklists: RoutineChecklist[];
  error: string | null;
  refresh: () => Promise<void>;
  createTask: (input: TaskInput) => Promise<void>;
  updateTask: (taskId: string, input: TaskInput) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  toggleTask: (taskId: string) => Promise<void>;
  createChecklist: (input: ChecklistInput) => Promise<void>;
  updateChecklist: (checklistId: string, input: ChecklistInput) => Promise<void>;
  deleteChecklist: (checklistId: string) => Promise<void>;
  createChecklistItem: (checklistId: string, input: ChecklistItemInput) => Promise<void>;
  updateChecklistItem: (itemId: string, input: ChecklistItemInput) => Promise<void>;
  deleteChecklistItem: (itemId: string) => Promise<void>;
  toggleChecklistItem: (itemId: string) => Promise<void>;
}

export const ResponsibilitiesContext = createContext<ResponsibilitiesContextValue>({
  state: "ready",
  tasks: [],
  checklists: [],
  error: null,
  refresh: async () => undefined,
  createTask: async () => undefined,
  updateTask: async () => undefined,
  deleteTask: async () => undefined,
  toggleTask: async () => undefined,
  createChecklist: async () => undefined,
  updateChecklist: async () => undefined,
  deleteChecklist: async () => undefined,
  createChecklistItem: async () => undefined,
  updateChecklistItem: async () => undefined,
  deleteChecklistItem: async () => undefined,
  toggleChecklistItem: async () => undefined,
});

export function useResponsibilities() {
  return useContext(ResponsibilitiesContext);
}
