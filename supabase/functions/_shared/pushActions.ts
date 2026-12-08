import type { PushKind } from "./push.ts";

export type PushActionId = "done" | "snooze";

export interface PushActionButton {
  action: PushActionId;
  title: string;
}

/** Context returned by the push_action_context database function. */
export interface PushActionContext {
  task_id: string;
  occurrence_date: string | null;
  task_due_date: string | null;
  local_today: string;
}

export interface PushActionPlan {
  actions: PushActionId[];
  occurrenceDate: string;
}

export interface PushPayloadInput {
  kind: PushKind;
  title: string;
  body: string;
  target_url: string;
  dedupe_key: string;
  alert?: boolean | null;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  alert?: true;
  actions?: PushActionButton[];
  actionToken?: string;
}

export const pushActionTokenLifetimeMs = 48 * 60 * 60 * 1000;

const actionTitles: Record<PushActionId, string> = {
  done: "Done",
  snooze: "Snooze 10 min",
};

/**
 * Due-task notifications get Done and Snooze. Assignment notifications get
 * Done only when the task is due today in the household's time zone. Tasks
 * whose completion is derived from subtasks have no context and no actions.
 */
export function planPushActions(
  kind: PushKind,
  context: PushActionContext | null | undefined,
): PushActionPlan | null {
  if (!context) return null;
  if (kind === "task_due" || kind === "household_task_due") {
    return context.occurrence_date
      ? { actions: ["done", "snooze"], occurrenceDate: context.occurrence_date }
      : null;
  }
  if (kind === "task_assigned") {
    return context.task_due_date && context.task_due_date === context.local_today
      ? { actions: ["done"], occurrenceDate: context.local_today }
      : null;
  }
  return null;
}

/** Snoozed copies share the original notification's tag so they replace it. */
export function notificationTag(dedupeKey: string) {
  return dedupeKey.replace(/:snooze:\d+$/, "");
}

export function buildPushPayload(
  record: PushPayloadInput,
  actions: PushActionId[] = [],
  actionToken?: string,
): PushPayload {
  const payload: PushPayload = {
    title: record.title,
    body: record.body,
    url: record.target_url,
    tag: notificationTag(record.dedupe_key),
  };
  if (record.alert === true) payload.alert = true;
  if (actions.length && actionToken) {
    payload.actions = actions.map((action) => ({ action, title: actionTitles[action] }));
    payload.actionToken = actionToken;
  }
  return payload;
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function createPushActionToken() {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashPushActionToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return hex(new Uint8Array(digest));
}

export function validPushActionToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function parsePushActionRequest(body: unknown) {
  if (!body || typeof body !== "object") return null;
  const { token, action } = body as { token?: unknown; action?: unknown };
  if (!validPushActionToken(token)) return null;
  if (action !== "done" && action !== "snooze") return null;
  return { token, action: action as PushActionId };
}

export type PushActionResult =
  | "done"
  | "snoozed"
  | "already_done"
  | "used"
  | "expired"
  | "invalid";

/** HTTP status for an apply_push_action result. */
export function pushActionStatus(result: unknown) {
  if (result === "done" || result === "snoozed" || result === "already_done") return 200;
  if (result === "used") return 409;
  if (result === "expired") return 410;
  return 404;
}
