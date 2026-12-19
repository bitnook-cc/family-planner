import { useCallback, useEffect, useRef, useState } from "react";
import type { PlannerEvent } from "../../data/fixtures";
import type { ResponsibilityTask } from "../../integrations/responsibilities";

/** null means "Everyone". */
export type PersonFocus = string | null;

/** Items with nobody assigned (or the "family" placeholder) belong to everyone. */
function forPerson(ids: string[], person: string) {
  const people = ids.filter((id) => id !== "family");
  return !people.length || people.includes(person);
}

export function eventForPerson(event: PlannerEvent, person: PersonFocus) {
  return !person || forPerson(event.profiles, person);
}

/**
 * The part of a task that belongs to the focused person. Routines keep only the
 * steps assigned to them (or to the whole household), using the same
 * inherit/household/explicit semantics as `effectiveProfileIds`.
 * Returns null when nothing in the task is theirs.
 */
export function taskForPerson(task: ResponsibilityTask, person: PersonFocus): ResponsibilityTask | null {
  if (!person) return task;
  if (!task.subtasks.length) return forPerson(task.profileIds, person) ? task : null;
  const subtasks = task.subtasks.filter((subtask) => forPerson(subtask.effectiveProfileIds, person));
  if (!subtasks.length) return null;
  if (subtasks.length === task.subtasks.length) return task;
  return { ...task, subtasks, completed: subtasks.every((subtask) => subtask.completed) };
}

export function tasksForPerson(tasks: ResponsibilityTask[], person: PersonFocus) {
  if (!person) return tasks;
  return tasks.flatMap((task) => {
    const focused = taskForPerson(task, person);
    return focused ? [focused] : [];
  });
}

export function possessive(name: string) {
  return `${name.trim()}’s`;
}

const storageKey = "homebase:today-focus:v1";
export const focusIdleMs = 10 * 60_000;
/** The wall tablet is passed between people, so it goes back to Everyone sooner. */
export const wallFocusIdleMs = 2 * 60_000;
const idleLimit = () => (document.documentElement.classList.contains("wall-mode") ? wallFocusIdleMs : focusIdleMs);

interface StoredFocus { person: string; lastActive: number }

function readStored(now: number): PersonFocus {
  try {
    const stored = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as StoredFocus | null;
    if (!stored || typeof stored.person !== "string" || now - stored.lastActive > focusIdleMs) return null;
    return stored.person;
  } catch { return null; }
}

function writeStored(person: PersonFocus, lastActive: number) {
  try {
    if (person) sessionStorage.setItem(storageKey, JSON.stringify({ person, lastActive }));
    else sessionStorage.removeItem(storageKey);
  } catch { /* Best effort. */ }
}

/**
 * Today's person focus. Kept for this browser session only, and it resets to
 * Everyone after ten minutes without any interaction (two in wall mode)
 * because the tablet is shared.
 */
export function usePersonFocus(validIds: string[]) {
  const [person, setPerson] = useState<PersonFocus>(() => readStored(Date.now()));
  const lastActive = useRef(0);
  const focused = person && validIds.includes(person) ? person : null;

  const choose = useCallback((next: PersonFocus) => {
    lastActive.current = Date.now();
    writeStored(next, lastActive.current);
    setPerson(next);
  }, []);

  useEffect(() => {
    if (!focused) return;
    lastActive.current = Math.max(lastActive.current, Date.now());
    let lastWrite = 0;
    const touch = () => {
      lastActive.current = Date.now();
      if (lastActive.current - lastWrite > 5_000) {
        lastWrite = lastActive.current;
        writeStored(focused, lastActive.current);
      }
    };
    const check = () => { if (Date.now() - lastActive.current >= idleLimit()) choose(null); };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const name of events) window.addEventListener(name, touch, { passive: true });
    const timer = window.setInterval(check, 15_000);
    return () => {
      for (const name of events) window.removeEventListener(name, touch);
      window.clearInterval(timer);
    };
  }, [choose, focused]);

  return [focused, choose] as const;
}
