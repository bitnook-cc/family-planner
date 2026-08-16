import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { initialChecklist, initialTasks } from "../../data/fixtures";
import {
  createChecklist as createChecklistRecord,
  createChecklistItem as createChecklistItemRecord,
  createTask as createTaskRecord,
  deleteChecklist as deleteChecklistRecord,
  deleteChecklistItem as deleteChecklistItemRecord,
  deleteTask as deleteTaskRecord,
  getResponsibilitiesSnapshot,
  setChecklistItemCompleted,
  setTaskCompleted,
  updateChecklist as updateChecklistRecord,
  updateChecklistItem as updateChecklistItemRecord,
  updateTask as updateTaskRecord,
} from "../../integrations/responsibilities";
import type {
  ResponsibilitiesSnapshot,
  ResponsibilityTask,
  RoutineChecklist,
  TaskInput,
} from "../../integrations/responsibilities";
import { supabase } from "../../integrations/supabase/client";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { ResponsibilitiesContext } from "./ResponsibilitiesContext";
import type { ResponsibilitiesContextValue, ResponsibilitiesState } from "./ResponsibilitiesContext";
import { isScheduledOn } from "./recurrence";

const cachePrefix = "family-planner:responsibilities:v1:";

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

function rebaseCachedSnapshot(snapshot: ResponsibilitiesSnapshot, today: string) {
  return {
    tasks: snapshot.tasks.map((task) => ({
      ...task,
      occurrenceDate: task.recurrence === "none" ? task.occurrenceDate : today,
      completed: task.recurrence !== "none" && task.occurrenceDate !== today ? false : task.completed,
      scheduledToday: task.recurrence === "none"
        ? (!task.dueDate || task.dueDate <= today)
        : isScheduledOn(task.recurrence, task.dueDate ?? task.occurrenceDate, today),
    })),
    checklists: snapshot.checklists.map((checklist) => ({
      ...checklist,
      scheduledToday: checklist.recurrence === "none"
        ? checklist.startsOn <= today
        : isScheduledOn(checklist.recurrence, checklist.startsOn, today),
      items: checklist.items.map((item) => ({
        ...item,
        occurrenceDate: checklist.recurrence === "none" ? item.occurrenceDate : today,
        completed: checklist.recurrence !== "none" && item.occurrenceDate !== today
          ? false
          : item.completed,
      })),
    })),
  } satisfies ResponsibilitiesSnapshot;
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
  }));
  const checklist: RoutineChecklist = {
    id: "school-morning",
    title: "School morning",
    recurrence: "weekdays",
    startsOn: today,
    scheduledToday: true,
    items: initialChecklist.map((item, position) => ({
      id: item.id,
      title: item.title,
      position,
      profileIds: item.profiles,
      completed: item.completed,
      occurrenceDate: today,
    })),
  };
  return { tasks, checklists: [checklist] };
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
  const [checklists, setChecklists] = useState<RoutineChecklist[]>(demo ? initial.checklists : []);
  const [error, setError] = useState<string | null>(null);
  const loadingRef = useRef(false);

  const applySnapshot = useCallback((snapshot: ResponsibilitiesSnapshot) => {
    setTasks(snapshot.tasks);
    setChecklists(snapshot.checklists);
    setState("ready");
    setError(null);
    if (household) saveCache(household.id, snapshot);
  }, [household]);

  const load = useCallback(async (showLoading = false) => {
    if (!household || !user || status !== "signedIn" || loadingRef.current) return;
    loadingRef.current = true;
    if (showLoading) setState("loading");
    try {
      applySnapshot(await getResponsibilitiesSnapshot(household.id, today));
    } catch {
      const cached = readCache(household.id);
      if (cached) {
        const rebased = rebaseCachedSnapshot(cached, today);
        setTasks(rebased.tasks);
        setChecklists(rebased.checklists);
        setState("ready");
        setError("Offline: showing the last cached tasks and checklists.");
      } else {
        setState("error");
        setError("Tasks and checklists could not be loaded.");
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
    const timer = window.setInterval(() => {
      const next = dateKey(timezone);
      setToday((current) => current === next ? current : next);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [timezone]);

  useEffect(() => {
    const client = supabase;
    if (!client || !household || status !== "signedIn") return;
    let refreshTimer: number | undefined;
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => void load(false), 120);
    };
    const channel = client.channel(`responsibilities:${household.id}`);
    for (const table of [
      "tasks",
      "task_profile_assignments",
      "task_completions",
      "checklists",
      "checklist_items",
      "checklist_item_profile_assignments",
      "checklist_item_completions",
    ]) {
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
    return { household, user };
  }, [household, user]);

  const value = useMemo<ResponsibilitiesContextValue>(() => ({
    state,
    tasks,
    checklists,
    error,
    refresh: () => load(true),
    createTask: async (input: TaskInput) => {
      if (demo) {
        setTasks((current) => [...current, {
          id: crypto.randomUUID(), title: input.title, notes: input.notes ?? null,
          dueDate: input.dueDate ?? null, dueTime: input.dueTime ?? null,
          recurrence: input.recurrence, profileIds: input.profileIds, completed: false,
          occurrenceDate: input.recurrence === "none" ? input.dueDate || today : today,
          scheduledToday: true, timing: input.dueTime || "Any time",
        }]);
        return;
      }
      const scope = requireScope();
      await createTaskRecord(scope.household.id, scope.user, input);
      await load(false);
    },
    updateTask: async (taskId, input) => {
      if (demo) {
        setTasks((current) => current.map((task) => task.id === taskId ? {
          ...task, ...input, notes: input.notes ?? null, dueDate: input.dueDate ?? null,
          dueTime: input.dueTime ?? null, profileIds: input.profileIds,
        } : task));
        return;
      }
      const scope = requireScope();
      await updateTaskRecord(scope.household.id, taskId, input);
      await load(false);
    },
    deleteTask: async (taskId) => {
      if (demo) { setTasks((current) => current.filter((task) => task.id !== taskId)); return; }
      const scope = requireScope();
      await deleteTaskRecord(scope.household.id, taskId);
      await load(false);
    },
    toggleTask: async (taskId) => {
      const task = tasks.find((candidate) => candidate.id === taskId);
      if (!task) return;
      setTasks((current) => current.map((item) => item.id === taskId ? { ...item, completed: !item.completed } : item));
      if (demo) return;
      const scope = requireScope();
      try {
        await setTaskCompleted(scope.household.id, scope.user, task.id, task.occurrenceDate, !task.completed);
      } finally {
        await load(false);
      }
    },
    createChecklist: async (input) => {
      if (demo) {
        setChecklists((current) => [...current, { id: crypto.randomUUID(), ...input, scheduledToday: true, items: [] }]);
        return;
      }
      const scope = requireScope();
      await createChecklistRecord(scope.household.id, scope.user, input);
      await load(false);
    },
    updateChecklist: async (checklistId, input) => {
      if (demo) {
        setChecklists((current) => current.map((checklist) => checklist.id === checklistId ? { ...checklist, ...input } : checklist));
        return;
      }
      const scope = requireScope();
      await updateChecklistRecord(scope.household.id, checklistId, input);
      await load(false);
    },
    deleteChecklist: async (checklistId) => {
      if (demo) { setChecklists((current) => current.filter((item) => item.id !== checklistId)); return; }
      const scope = requireScope();
      await deleteChecklistRecord(scope.household.id, checklistId);
      await load(false);
    },
    createChecklistItem: async (checklistId, input) => {
      if (demo) {
        setChecklists((current) => current.map((checklist) => checklist.id === checklistId ? {
          ...checklist,
          items: [...checklist.items, { id: crypto.randomUUID(), title: input.title, profileIds: input.profileIds, position: checklist.items.length, completed: false, occurrenceDate: today }],
        } : checklist));
        return;
      }
      const scope = requireScope();
      const checklist = checklists.find((candidate) => candidate.id === checklistId);
      await createChecklistItemRecord(scope.household.id, checklistId, checklist?.items.length ?? 0, input);
      await load(false);
    },
    updateChecklistItem: async (itemId, input) => {
      if (demo) {
        setChecklists((current) => current.map((checklist) => ({
          ...checklist,
          items: checklist.items.map((item) => item.id === itemId ? { ...item, title: input.title, profileIds: input.profileIds } : item),
        })));
        return;
      }
      const scope = requireScope();
      await updateChecklistItemRecord(scope.household.id, itemId, input);
      await load(false);
    },
    deleteChecklistItem: async (itemId) => {
      if (demo) {
        setChecklists((current) => current.map((checklist) => ({ ...checklist, items: checklist.items.filter((item) => item.id !== itemId) })));
        return;
      }
      const scope = requireScope();
      await deleteChecklistItemRecord(scope.household.id, itemId);
      await load(false);
    },
    toggleChecklistItem: async (itemId) => {
      const item = checklists.flatMap((checklist) => checklist.items).find((candidate) => candidate.id === itemId);
      if (!item) return;
      setChecklists((current) => current.map((checklist) => ({
        ...checklist,
        items: checklist.items.map((candidate) => candidate.id === itemId ? { ...candidate, completed: !candidate.completed } : candidate),
      })));
      if (demo) return;
      const scope = requireScope();
      try {
        await setChecklistItemCompleted(scope.household.id, scope.user, item.id, item.occurrenceDate, !item.completed);
      } finally {
        await load(false);
      }
    },
  }), [checklists, demo, error, load, requireScope, state, tasks, today]);

  return <ResponsibilitiesContext.Provider value={value}>{children}</ResponsibilitiesContext.Provider>;
}
