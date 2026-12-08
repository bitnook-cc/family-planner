// @deno-types="npm:@types/web-push@3.6.4"
import webpush from "npm:web-push@3.6.7";
import { corsHeaders, isAllowedRequestOrigin, json } from "../_shared/http.ts";
import {
  adminClient,
  authenticatedUser,
  isServiceRequest,
} from "../_shared/supabase.ts";
import {
  pushPreferenceColumn,
  pushRetryDelay,
  validPushEndpoint,
  validPushKey,
} from "../_shared/push.ts";
import type { PushKind } from "../_shared/push.ts";
import {
  buildPushPayload,
  createPushActionToken,
  hashPushActionToken,
  planPushActions,
  pushActionTokenLifetimeMs,
} from "../_shared/pushActions.ts";
import type { PushActionContext } from "../_shared/pushActions.ts";
import { syncTravel } from "../_shared/travel.ts";

interface PushRequest {
  action?: "register" | "status" | "unregister" | "dispatch";
  householdId?: string;
  endpoint?: string;
  p256dh?: string;
  auth?: string;
  userAgent?: string;
  preferences?: {
    taskAssignments?: boolean;
    taskDue?: boolean;
    householdTasks?: boolean;
    leaveTime?: boolean;
  };
}

interface OutboxRecord {
  id: number;
  household_id: string;
  recipient_user_id: string;
  task_id: string | null;
  kind: PushKind;
  title: string;
  body: string;
  target_url: string;
  dedupe_key: string;
  attempts: number;
  occurrence_date: string | null;
  /** Set by the task alert feature on due-task messages; absent on older rows. */
  alert?: boolean | null;
}

interface SubscriptionRecord {
  id: string;
  endpoint: string;
  p256dh_key: string;
  auth_key: string;
  failure_count: number;
}

function requiredEnvironment(name: string) {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

async function isHouseholdMember(userId: string, householdId?: string) {
  if (!householdId) return false;
  const { data, error } = await adminClient()
    .from("household_members")
    .select("user_id")
    .eq("household_id", householdId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

function pushStatus(error: unknown) {
  if (!error || typeof error !== "object" || !("statusCode" in error)) return null;
  return typeof error.statusCode === "number" ? error.statusCode : null;
}

async function finishOutbox(
  record: OutboxRecord,
  result: "sent" | "discarded" | "retry",
  lastError: string | null,
) {
  const update = result === "retry"
    ? {
        status: "pending",
        claimed_at: null,
        available_at: new Date(Date.now() + pushRetryDelay(record.attempts) * 60_000).toISOString(),
        last_error: lastError,
      }
    : {
        status: result,
        claimed_at: null,
        sent_at: result === "sent" ? new Date().toISOString() : null,
        last_error: lastError,
      };
  const { error } = await adminClient().from("push_notification_outbox")
    .update(update)
    .eq("id", record.id)
    .eq("status", "processing");
  if (error) throw error;
}

// Issues one capability token per delivery attempt. Failing to issue one only
// drops the action buttons; the notification itself is still delivered.
async function notificationPayload(record: OutboxRecord) {
  if (!record.task_id) return buildPushPayload(record);
  try {
    const { data, error } = await adminClient().rpc("push_action_context", { message_id: record.id });
    if (error) throw error;
    const context = (Array.isArray(data) ? data[0] : data) as PushActionContext | null;
    const plan = planPushActions(record.kind, context);
    if (!plan || !context) return buildPushPayload(record);
    const token = createPushActionToken();
    const { error: tokenError } = await adminClient().from("push_action_tokens").insert({
      token_hash: await hashPushActionToken(token),
      outbox_id: record.id,
      household_id: record.household_id,
      user_id: record.recipient_user_id,
      task_id: context.task_id,
      occurrence_date: plan.occurrenceDate,
      actions: plan.actions,
      expires_at: new Date(Date.now() + pushActionTokenLifetimeMs).toISOString(),
    });
    if (tokenError) throw tokenError;
    return buildPushPayload(record, plan.actions, token);
  } catch {
    console.warn("Notification actions could not be prepared");
    return buildPushPayload(record);
  }
}

async function deliver(record: OutboxRecord) {
  const { data: current, error: currentError } = await adminClient().rpc(record.kind === "leave_time" ? "leave_message_is_current" : "push_message_is_current", { message_id: record.id });
  if (currentError) throw currentError;
  if (!current) { await finishOutbox(record, "discarded", "Notification is no longer current"); return { sent: 0, discarded: 1, retried: 0 }; }
  const column = pushPreferenceColumn(record.kind);
  const { data, error } = await adminClient().from("push_subscriptions")
    .select("id, endpoint, p256dh_key, auth_key, failure_count")
    .eq("household_id", record.household_id)
    .eq("user_id", record.recipient_user_id)
    .eq("enabled", true)
    .eq(column, true);
  if (error) throw error;
  const { data: receipts, error: receiptError } = await adminClient().from("push_delivery_receipts").select("subscription_id").eq("outbox_id", record.id);
  if (receiptError) throw receiptError;
  const delivered = new Set((receipts ?? []).map((r) => r.subscription_id));
  const subscriptions = ((data ?? []) as SubscriptionRecord[]).filter((s) => !delivered.has(s.id));
  if (!subscriptions.length && delivered.size) { await finishOutbox(record, "sent", null); return { sent: 0, discarded: 0, retried: 0 }; }
  if (!subscriptions.length) {
    await finishOutbox(record, "discarded", "No enabled recipient subscriptions");
    return { sent: 0, discarded: 1, retried: 0 };
  }

  const payload = JSON.stringify(await notificationPayload(record));
  let sent = 0;
  let transientFailures = 0;
  const errors: string[] = [];

  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh_key, auth: subscription.auth_key },
      }, payload, { TTL: 24 * 60 * 60, urgency: "normal" });
      sent += 1;
      const { error: receiptError } = await adminClient().from("push_delivery_receipts").upsert({ outbox_id: record.id, subscription_id: subscription.id });
      if (receiptError) throw receiptError;
      await adminClient().from("push_subscriptions").update({
        failure_count: 0,
        last_success_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq("id", subscription.id);
    } catch (sendError) {
      const status = pushStatus(sendError);
      errors.push(status ? `Push service returned ${status}` : "Push service request failed");
      if (status === 404 || status === 410) {
        await adminClient().from("push_subscriptions").delete().eq("id", subscription.id);
      } else {
        transientFailures += 1;
        await adminClient().from("push_subscriptions").update({
          failure_count: subscription.failure_count + 1,
          updated_at: new Date().toISOString(),
        }).eq("id", subscription.id);
      }
    }
  }));

  const lastError = errors.length ? [...new Set(errors)].join("; ").slice(0, 1000) : null;
  if (transientFailures > 0 && record.attempts < 5) {
    await finishOutbox(record, "retry", lastError);
    return { sent, discarded: 0, retried: 1 };
  }
  if (sent > 0) {
    await finishOutbox(record, "sent", lastError);
    return { sent, discarded: 0, retried: 0 };
  }
  await finishOutbox(record, "discarded", lastError ?? "Subscriptions expired");
  return { sent: 0, discarded: 1, retried: 0 };
}

async function dispatch(householdId: string | null) {
  webpush.setVapidDetails(
    requiredEnvironment("WEB_PUSH_VAPID_SUBJECT"),
    requiredEnvironment("WEB_PUSH_VAPID_PUBLIC_KEY"),
    requiredEnvironment("WEB_PUSH_VAPID_PRIVATE_KEY"),
  );

  const admin = adminClient();
  const { error: enqueueError } = await admin.rpc("enqueue_due_task_notifications", {
    target_household_id: householdId,
  });
  if (enqueueError) throw enqueueError;
  const { data: travelHouseholds, error: travelError } = await admin.rpc("travel_households_to_refresh", { target_household: householdId });
  if (!travelError) {
    for (const item of travelHouseholds ?? []) {
      await syncTravel(item.household_id).catch(() => undefined);
    }
    const { error } = await admin.rpc("enqueue_leave_notifications", { target_household: householdId });
    if (error) console.warn("Leave-time notifications could not be queued");
  }
  const { error: tokenCleanupError } = await admin.from("push_action_tokens")
    .delete()
    .lt("expires_at", new Date().toISOString());
  if (tokenCleanupError) console.warn("Expired notification action tokens could not be removed");
  const { data, error } = await admin.rpc("claim_push_notifications", {
    batch_size: 50,
    target_household_id: householdId,
  });
  if (error) throw error;

  const totals = { claimed: 0, sent: 0, discarded: 0, retried: 0 };
  for (const record of (data ?? []) as OutboxRecord[]) {
    totals.claimed += 1;
    const result = await deliver(record);
    totals.sent += result.sent;
    totals.discarded += result.discarded;
    totals.retried += result.retried;
  }
  return totals;
}

Deno.serve(async (request) => {
  if (!isAllowedRequestOrigin(request)) {
    return new Response("Forbidden", { status: 403, headers: { Vary: "Origin" } });
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);

  const body = await request.json().catch(() => null) as PushRequest | null;
  const serviceRequest = isServiceRequest(request);
  const user = serviceRequest ? null : await authenticatedUser(request);
  if (!serviceRequest && !user) return json(request, { error: "Unauthorized" }, 401);

  try {
    if (body?.action === "register" && user) {
      if (
        !(await isHouseholdMember(user.id, body.householdId)) ||
        !validPushEndpoint(body.endpoint) ||
        !validPushKey(body.p256dh, 20) ||
        !validPushKey(body.auth)
      ) {
        return json(request, { error: "Push subscription is invalid" }, 400);
      }
      const preferences = body.preferences ?? {};
      const { error } = await adminClient().from("push_subscriptions").upsert({
        household_id: body.householdId,
        user_id: user.id,
        endpoint: body.endpoint,
        p256dh_key: body.p256dh,
        auth_key: body.auth,
        user_agent: body.userAgent?.slice(0, 1000) || null,
        task_assignments: preferences.taskAssignments !== false,
        task_due: preferences.taskDue !== false,
        household_tasks: preferences.householdTasks === true,
        leave_time: preferences.leaveTime === true,
        enabled: true,
        failure_count: 0,
        updated_at: new Date().toISOString(),
      }, { onConflict: "endpoint" });
      if (error) throw error;
      return json(request, { registered: true });
    }

    if (body?.action === "status" && user) {
      if (!validPushEndpoint(body.endpoint)) return json(request, { registered: false });
      const { data, error } = await adminClient().from("push_subscriptions")
        .select("task_assignments, task_due, household_tasks, leave_time")
        .eq("endpoint", body.endpoint)
        .eq("user_id", user.id)
        .eq("enabled", true)
        .maybeSingle();
      if (error) throw error;
      return json(request, {
        registered: Boolean(data),
        preferences: data
          ? {
              taskAssignments: data.task_assignments,
              taskDue: data.task_due,
              householdTasks: data.household_tasks,
              leaveTime: data.leave_time,
            }
          : null,
      });
    }

    if (body?.action === "unregister" && user) {
      if (validPushEndpoint(body.endpoint)) {
        const { error } = await adminClient().from("push_subscriptions")
          .delete()
          .eq("endpoint", body.endpoint)
          .eq("user_id", user.id);
        if (error) throw error;
      }
      return json(request, { registered: false });
    }

    if (body?.action === "dispatch") {
      const householdId = body.householdId ?? null;
      if (!serviceRequest && !(await isHouseholdMember(user!.id, householdId ?? undefined))) {
        return json(request, { error: "Household access is required" }, 403);
      }
      return json(request, await dispatch(householdId));
    }

    return json(request, { error: "Unknown action" }, 400);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Push notification request failed");
    return json(request, { error: "Push notification service is unavailable" }, 502);
  }
});
