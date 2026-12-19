import { createContext, useContext } from "react";
import type { ResponsibilityTask, TaskInput } from "../../integrations/responsibilities";

export type ResponsibilitiesState = "loading" | "ready" | "error";

export interface ResponsibilitiesContextValue {
  state: ResponsibilitiesState;
  tasks: ResponsibilityTask[];
  error: string | null;
  refresh: () => Promise<void>;
  createTask: (input: TaskInput) => Promise<void>;
  updateTask: (taskId: string, input: TaskInput) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  toggleTask: (taskId: string) => Promise<void>;
}

export const ResponsibilitiesContext = createContext<ResponsibilitiesContextValue>({
  state: "ready",
  tasks: [],
  error: null,
  refresh: async () => undefined,
  createTask: async () => undefined,
  updateTask: async () => undefined,
  deleteTask: async () => undefined,
  toggleTask: async () => undefined,
});

export function useResponsibilities() {
  return useContext(ResponsibilitiesContext);
}
