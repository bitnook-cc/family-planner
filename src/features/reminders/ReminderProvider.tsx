import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  acknowledgeReminder as saveAcknowledgement,
  createReminder as createReminderRecord,
  deleteReminder as deleteReminderRecord,
  getReminderSnapshot,
  updateReminder as updateReminderRecord,
} from "../../integrations/reminders";
import type {
  HouseholdReminder,
  ReminderInput,
  ReminderSnapshot,
} from "../../integrations/reminders";
import { supabase } from "../../integrations/supabase/client";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { isScheduledOn } from "../responsibilities/recurrence";
import { ReminderContext } from "./ReminderContext";
import type { ReminderContextValue, ReminderState } from "./ReminderContext";
import { reminderOccurrenceDate, zonedDateTime } from "./reminderSchedule";

const cachePrefix = "homebase:reminders:v1:";
const pendingPrefix = "homebase:reminder-acknowledgements:v1:";

interface PendingAcknowledgement {
  reminderId: string;
  occurrenceDate: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Device-local resilience must not block household reminder writes.
  }
}

function acknowledgementKey(reminderId: string, occurrenceDate: string) {
  return `${reminderId}:${occurrenceDate}`;
}

function applyPendingAcknowledgements(
  snapshot: ReminderSnapshot,
  today: string,
  pending: PendingAcknowledgement[],
) {
  const pendingKeys = new Set(pending.map((item) =>
    acknowledgementKey(item.reminderId, item.occurrenceDate)));
  return {
    reminders: snapshot.reminders.map((reminder) => {
      const occurrenceDate = reminderOccurrenceDate(reminder, today);
      const sameOccurrence = occurrenceDate === reminder.occurrenceDate;
      return {
        ...reminder,
        occurrenceDate,
        scheduledToday: isScheduledOn(reminder.recurrence, reminder.startsOn, today),
        acknowledged: (sameOccurrence && reminder.acknowledged) ||
          pendingKeys.has(acknowledgementKey(reminder.id, occurrenceDate)),
        acknowledgedAt: sameOccurrence ? reminder.acknowledgedAt : null,
      };
    }),
  } satisfies ReminderSnapshot;
}

export function ReminderProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const { household } = useHousehold();
  const demo = status === "unconfigured";
  const timezone = household?.timezone ?? "Australia/Sydney";
  const [clock, setClock] = useState(() => new Date());
  const today = zonedDateTime(clock, timezone).date;
  const [state, setState] = useState<ReminderState>(demo ? "ready" : "loading");
  const [reminders, setReminders] = useState<HouseholdReminder[]>([]);
  const [error, setError] = useState<string | null>(null);
  const loadingRef = useRef(false);
  const pendingRef = useRef<PendingAcknowledgement[]>([]);
  const flushingRef = useRef(false);

  useEffect(() => {
    const interval = window.setInterval(() => setClock(new Date()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const applySnapshot = useCallback((snapshot: ReminderSnapshot) => {
    const rebased = applyPendingAcknowledgements(snapshot, today, pendingRef.current);
    setReminders(rebased.reminders);
    setState("ready");
    setError(null);
    if (household) writeJson(`${cachePrefix}${household.id}`, snapshot);
  }, [household, today]);

  const load = useCallback(async (showLoading = false) => {
    if (!household || !user || status !== "signedIn" || loadingRef.current) return;
    loadingRef.current = true;
    if (showLoading) setState("loading");
    try {
      if (!navigator.onLine) throw new Error("Offline");
      applySnapshot(await getReminderSnapshot(household.id, today));
    } catch {
      const cached = readJson<ReminderSnapshot | null>(`${cachePrefix}${household.id}`, null);
      if (cached) {
        const rebased = applyPendingAcknowledgements(cached, today, pendingRef.current);
        setReminders(rebased.reminders);
        setState("ready");
        setError("Offline: showing cached reminders.");
      } else {
        setState("error");
        setError("Reminders could not be loaded.");
      }
    } finally {
      loadingRef.current = false;
    }
  }, [applySnapshot, household, status, today, user]);

  const flushPending = useCallback(async () => {
    if (!household || !user || !navigator.onLine || !pendingRef.current.length || flushingRef.current) return;
    flushingRef.current = true;
    for (const item of [...pendingRef.current]) {
      try {
        await saveAcknowledgement(household.id, user, item.reminderId, item.occurrenceDate);
        pendingRef.current = pendingRef.current.filter((pending) => acknowledgementKey(pending.reminderId, pending.occurrenceDate) !== acknowledgementKey(item.reminderId, item.occurrenceDate));
      } catch { /* Keep failed and newly queued acknowledgements. */ }
    }
    writeJson(`${pendingPrefix}${household.id}`, pendingRef.current);
    flushingRef.current = false;
    if (!pendingRef.current.length) await load(false);
  }, [household, load, user]);

  useEffect(() => {
    if (!household) return;
    pendingRef.current = readJson<PendingAcknowledgement[]>(
      `${pendingPrefix}${household.id}`,
      [],
    );
    if (demo) return;
    void Promise.resolve().then(async () => {
      await load(true);
      await flushPending();
    });
  }, [demo, flushPending, household, load]);

  useEffect(() => {
    if (!household || status !== "signedIn" || !supabase) return;
    const client = supabase;
    let timer = 0;
    const scheduleRefresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(false), 120);
    };
    const channel = client.channel(`reminders:${household.id}`);
    for (const table of [
      "reminders",
      "reminder_profile_assignments",
      "reminder_acknowledgements",
    ]) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `household_id=eq.${household.id}` },
        scheduleRefresh,
      );
    }
    channel.subscribe();
    window.addEventListener("online", flushPending);
    const retryTimer = window.setInterval(() => { void flushPending(); void load(false); }, 60_000);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", flushPending);
      window.clearInterval(retryTimer);
      void client.removeChannel(channel);
    };
  }, [flushPending, household, load, status]);

  const value = useMemo<ReminderContextValue>(() => ({
    state,
    reminders,
    error,
    refresh: () => load(true),
    createReminder: async (input: ReminderInput) => {
      if (demo) {
        setReminders((current) => [...current, {
          id: crypto.randomUUID(),
          title: input.title.trim(),
          notes: input.notes?.trim() || null,
          startsOn: input.startsOn,
          reminderTime: input.reminderTime,
          recurrence: input.recurrence,
          profileIds: input.profileIds,
          occurrenceDate: reminderOccurrenceDate(input, today),
          scheduledToday: isScheduledOn(input.recurrence, input.startsOn, today),
          acknowledged: false,
          acknowledgedAt: null,
        }]);
        return;
      }
      if (!household || !user) throw new Error("Household is unavailable");
      await createReminderRecord(household.id, user, input);
      await load(false);
    },
    updateReminder: async (reminderId, input) => {
      if (demo) {
        setReminders((current) => current.map((reminder) => reminder.id === reminderId
          ? {
              ...reminder,
              ...input,
              notes: input.notes?.trim() || null,
              occurrenceDate: reminderOccurrenceDate(input, today),
              acknowledged: false,
              acknowledgedAt: null,
            }
          : reminder));
        return;
      }
      if (!household) throw new Error("Household is unavailable");
      await updateReminderRecord(household.id, reminderId, input);
      await load(false);
    },
    deleteReminder: async (reminderId) => {
      if (demo) {
        setReminders((current) => current.filter((reminder) => reminder.id !== reminderId));
        return;
      }
      try {
        if (!household) throw new Error("Household is unavailable");
        if (!navigator.onLine) throw new Error("An internet connection is required.");
        await deleteReminderRecord(household.id, reminderId);
        await load(false);
      } catch { setError("Reminder could not be deleted. Check your connection and try again."); }
    },
    acknowledgeReminder: async (reminderId) => {
      const reminder = reminders.find((candidate) => candidate.id === reminderId);
      if (!reminder || reminder.acknowledged) return;
      setReminders((current) => current.map((item) => item.id === reminderId
        ? { ...item, acknowledged: true, acknowledgedAt: new Date().toISOString() }
        : item));
      if (demo || !household || !user) return;

      const pending = {
        reminderId,
        occurrenceDate: reminder.occurrenceDate,
      };
      if (!pendingRef.current.some((item) =>
        acknowledgementKey(item.reminderId, item.occurrenceDate) ===
          acknowledgementKey(pending.reminderId, pending.occurrenceDate))) {
        pendingRef.current = [...pendingRef.current, pending];
        writeJson(`${pendingPrefix}${household.id}`, pendingRef.current);
      }
      try {
        await saveAcknowledgement(
          household.id,
          user,
          reminder.id,
          reminder.occurrenceDate,
        );
        pendingRef.current = pendingRef.current.filter((item) =>
          acknowledgementKey(item.reminderId, item.occurrenceDate) !==
            acknowledgementKey(reminder.id, reminder.occurrenceDate));
        writeJson(`${pendingPrefix}${household.id}`, pendingRef.current);
        await load(false);
      } catch {
        setError("Acknowledged on this device. Homebase will sync it when online.");
      }
    },
  }), [demo, error, household, load, reminders, state, today, user]);

  return <ReminderContext.Provider value={value}>{children}</ReminderContext.Provider>;
}
