export type PushKind = "task_assigned" | "task_due" | "household_task_due" | "leave_time";

export function validPushEndpoint(value?: string) {
  if (!value || value.length < 20 || value.length > 4096) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function validPushKey(value?: string, minimum = 8) {
  return Boolean(
    value &&
      value.length >= minimum &&
      value.length <= 512 &&
      /^[A-Za-z0-9_-]+$/.test(value),
  );
}

export function pushPreferenceColumn(kind: PushKind) {
  if (kind === "leave_time") return "leave_time";
  if (kind === "task_assigned") return "task_assignments";
  if (kind === "household_task_due") return "household_tasks";
  return "task_due";
}

export function pushRetryDelay(attempts: number) {
  return Math.min(60, 2 ** Math.min(Math.max(attempts, 0), 6));
}
