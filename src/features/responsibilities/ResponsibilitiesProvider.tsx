import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { initialRoutineSubtasks, initialTasks } from "../../data/fixtures";
import {
  createTask as createTaskRecord,
  deleteTask as deleteTaskRecord,
  getResponsibilitiesSnapshot,
  setTaskCompleted,
  updateTask as updateTaskRecord,
} from "../../integrations/responsibilities";
import type {
  ResponsibilitiesSnapshot,
  ResponsibilitySubtask,
  ResponsibilityTask,
  TaskInput,
} from "../../integrations/responsibilities";
import { supabase } from "../../integrations/supabase/client";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { ResponsibilitiesContext } from "./ResponsibilitiesContext";
import type { ResponsibilitiesContextValue, ResponsibilitiesState } from "./ResponsibilitiesContext";
import { isScheduledOn } from "./recurrence";

const cachePrefix = "homebase:responsibilities:v2:";

function dateKey(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function readCache(householdId: string): ResponsibilitiesSnapshot | null {
  try {
    const value = localStorage.getItem(`${cachePrefix}${householdId}`);
    return value ? JSON.parse(value) as ResponsibilitiesSnapshot : null;
  } catch {
    return null;
  }
}

function saveCache(householdId: string, snapshot: ResponsibilitiesSnapshot) {
  try {
    localStorage.setItem(`${cachePrefix}${householdId}`, JSON.stringify(snapshot));
  } catch {
    // Cached viewing is best-effort and must never block normal writes.
  }
}

function rebaseCachedSnapshot(snapshot: ResponsibilitiesSnapshot, today: string): ResponsibilitiesSnapshot {
  return {
    tasks: snapshot.tasks.map((task) => {
      const occurrenceChanged = task.recurrence !== "none" && task.occurrenceDate !== today;
      const subtasks = task.subtasks.map((subtask) => ({
        ...subtask,
        occurrenceDate: occurrenceChanged ? today : subtask.occurrenceDate,
        completed: occurrenceChanged ? false : subtask.completed,
      }));
      return {
        ...task,
        occurrenceDate: occurrenceChanged ? today : task.occurrenceDate,
        completed: occurrenceChanged
          ? false
          : subtasks.length > 0 ? subtasks.every((subtask) => subtask.completed) : task.completed,
        scheduledToday: task.recurrence === "none"
          ? (!task.dueDate || task.dueDate <= today)
          : isScheduledOn(task.recurrence, task.dueDate ?? task.occurrenceDate, today),
        subtasks,
      };
    }),
  };
}

function demoSnapshot(today: string): ResponsibilitiesSnapshot {
  const tasks: ResponsibilityTask[] = initialTasks.map((task) => ({
    id: task.id,
    title: task.title,
    notes: null,
    dueDate: today,
    dueTime: null,
    recurrence: "none",
    profileIds: task.profiles,
    completed: task.completed,
    occurrenceDate: today,
    scheduledToday: true,
    timing: task.timing,
    subtasks: [],
  }));
  const schoolMorningSubtasks: ResponsibilitySubtask[] = initialRoutineSubtasks.map((item, position) => ({
    id: item.id,
    title: item.title,
    position,
    assignmentMode: "explicit",
    profileIds: item.profiles,
    effectiveProfileIds: item.profiles,
    completed: item.completed,
    occurrenceDate: today,
  }));
  tasks.push({
    id: "school-morning",
    title: "School morning",
    notes: null,
    dueDate: today,
    dueTime: null,
    recurrence: "weekdays",
    profileIds: [],
    completed: schoolMorningSubtasks.every((subtask) => subtask.completed),
    occurrenceDate: today,
    scheduledToday: isScheduledOn("weekdays", today, today),
    timing: "Weekdays · Any time",
    subtasks: schoolMorningSubtasks,
  });
  return { tasks };
}

function createDemoTask(input: TaskInput, today: string, existing?: ResponsibilityTask): ResponsibilityTask {
  const occurrence = input.recurrence === "none" ? input.dueDate || today : today;
  const rootProfileIds = input.profileIds;
  const existingSubtasks = new Map(existing?.subtasks.map((subtask) => [subtask.id, subtask]) ?? []);
  const subtasks = input.subtasks.map((subtask, position): ResponsibilitySubtask => {
    const id = subtask.id ?? crypto.randomUUID();
    const previous = existingSubtasks.get(id);
    return {
      id,
      title: subtask.title,
      position,
      assignmentMode: subtask.assignmentMode,
      profileIds: subtask.assignmentMode === "explicit" ? subtask.profileIds : [],
      effectiveProfileIds: subtask.assignmentMode === "inherit" ? rootProfileIds : subtask.profileIds,
      completed: previous?.completed ?? false,
      occurrenceDate: occurrence,
    };
  });
  return {
    id: existing?.id ?? crypto.randomUUID(),
    title: input.title,
    notes: input.notes ?? null,
    dueDate: input.dueDate ?? null,
    dueTime: input.dueTime ?? null,
    recurrence: input.recurrence,
    profileIds: rootProfileIds,
    completed: subtasks.length > 0 ? subtasks.every((subtask) => subtask.completed) : existing?.completed ?? false,
    occurrenceDate: occurrence,
    scheduledToday: input.recurrence === "none"
      ? (!input.dueDate || input.dueDate <= today)
      : isScheduledOn(input.recurrence, input.dueDate ?? today, today),
    timing: input.dueTime || "Any time",
    subtasks,
  };
}

function findTask(tasks: ResponsibilityTask[], taskId: string) {
  for (const root of tasks) {
    if (root.id === taskId) return { root, targets: root.subtasks.length ? root.subtasks : [root] };
    const subtask = root.subtasks.find((candidate) => candidate.id === taskId);
    if (subtask) return { root, targets: [subtask] };
  }
  return null;
}

function setTaskState(tasks: ResponsibilityTask[], targetIds: Set<string>, completed: boolean) {
  return tasks.map((root) => {
    if (!root.subtasks.length) {
      return targetIds.has(root.id) ? { ...root, completed } : root;
    }
    const subtasks = root.subtasks.map((subtask) => targetIds.has(subtask.id)
      ? { ...subtask, completed }
      : subtask);
    return { ...root, subtasks, completed: subtasks.every((subtask) => subtask.completed) };
  });
}

export function ResponsibilitiesProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const { household } = useHousehold();
  const demo = status === "unconfigured";
  const timezone = household?.timezone ?? "Australia/Sydney";
  const [today, setToday] = useState(() => dateKey(timezone));
  const initial = demoSnapshot(today);
  const [state, setState] = useState<ResponsibilitiesState>(demo ? "ready" : "loading");
  const [tasks, setTasks] = useState<ResponsibilityTask[]>(demo ? initial.tasks : []);
  const [error, setError] = useState<string | null>(null);
  const loadingRef = useRef(false);
  const mutatingRef = useRef(new Set<string>());

  const applySnapshot = useCallback((snapshot: ResponsibilitiesSnapshot) => {
    setTasks(snapshot.tasks);
    setState("ready");
    setError(null);
    if (household) saveCache(household.id, snapshot);
  }, [household]);

  const load = useCallback(async (showLoading = false) => {
    if (!household || !user || status !== "signedIn" || loadingRef.current) return;
    loadingRef.current = true;
    if (showLoading) setState("loading");
    try {
      if (!navigator.onLine) throw new Error("Offline");
      applySnapshot(await getResponsibilitiesSnapshot(household.id, today));
    } catch {
      const cached = readCache(household.id);
      if (cached) {
        setTasks(rebaseCachedSnapshot(cached, today).tasks);
        setState("ready");
        setError("Offline: showing the last cached tasks.");
      } else {
        setState("error");
        setError("Tasks could not be loaded.");
      }
    } finally {
      loadingRef.current = false;
    }
  }, [applySnapshot, household, status, today, user]);

  useEffect(() => {
    if (demo) return;
    void Promise.resolve().then(() => load(true));
  }, [demo, load]);

  useEffect(() => {
    void Promise.resolve().then(() => setToday(dateKey(timezone)));
    const timer = window.setInterval(() => {
      const next = dateKey(timezone);
      setToday((current) => current === next ? current : next);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [timezone]);

  useEffect(() => {
    const reload = () => void load(false);
    window.addEventListener("online", reload);
    window.addEventListener("focus", reload);
    const timer = window.setInterval(reload, 60_000);
    return () => { window.removeEventListener("online", reload); window.removeEventListener("focus", reload); window.clearInterval(timer); };
  }, [load]);

  useEffect(() => {
    const client = supabase;
    if (!client || !household || status !== "signedIn") return;
    let refreshTimer: number | undefined;
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => void load(false), 120);
    };
    const channel = client.channel(`responsibilities:${household.id}`);
    for (const table of ["tasks", "task_profile_assignments", "task_completions"]) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `household_id=eq.${household.id}` },
        scheduleRefresh,
      );
    }
    channel.subscribe();
    return () => {
      window.clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [household, load, status]);

  const requireScope = useCallback(() => {
    if (!household || !user) throw new Error("Household is unavailable");
    if (!navigator.onLine) throw new Error("Task changes need an internet connection.");
    return { household, user };
  }, [household, user]);

  const value = useMemo<ResponsibilitiesContextValue>(() => ({
    state,
    tasks,
    error,
    refresh: () => load(true),
    createTask: async (input) => {
      if (demo) {
        setTasks((current) => [...current, createDemoTask(input, today)]);
        return;
      }
      const scope = requireScope();
      await createTaskRecord(scope.household.id, scope.user, input);
      await load(false);
    },
    updateTask: async (taskId, input) => {
      if (demo) {
        setTasks((current) => current.map((task) => task.id === taskId
          ? createDemoTask(input, today, task)
          : task));
        return;
      }
      const scope = requireScope();
      await updateTaskRecord(scope.household.id, taskId, input);
      await load(false);
    },
    deleteTask: async (taskId) => {
      if (demo) {
        setTasks((current) => current.filter((task) => task.id !== taskId));
        return;
      }
      try {
        const scope = requireScope();
        await deleteTaskRecord(scope.household.id, taskId);
        await load(false);
      } catch { setError("Task could not be deleted. Check your connection and try again."); }
    },
    toggleTask: async (taskId) => {
      if (!demo && !navigator.onLine) { setError("Offline: task changes need an internet connection."); return; }
      const match = findTask(tasks, taskId);
      if (!match) return;
      if (match.targets.some((target) => mutatingRef.current.has(target.id))) return;
      const completed = !match.targets.every((target) => target.completed);
      const targetIds = new Set(match.targets.map((target) => target.id));
      setTasks((current) => setTaskState(current, targetIds, completed));
      if (demo) return;
      for (const id of targetIds) mutatingRef.current.add(id);
      try {
        const scope = requireScope();
        await setTaskCompleted(
          scope.household.id,
          scope.user,
          [...targetIds],
          match.root.occurrenceDate,
          completed,
        );
        await load(false);
      } catch {
        setTasks((current) => match.targets.reduce((restored, target) =>
          setTaskState(restored, new Set([target.id]), target.completed), current));
        setError("Completion could not be saved. Please try again.");
      } finally {
        for (const id of targetIds) mutatingRef.current.delete(id);
      }
    },
  }), [demo, error, load, requireScope, state, tasks, today]);

  return <ResponsibilitiesContext.Provider value={value}>{children}</ResponsibilitiesContext.Provider>;
}
