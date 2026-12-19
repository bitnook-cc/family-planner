import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDebugMount } from "../../lib/debug";
import type { ReactNode } from "react";
import { initialShopping } from "../../data/fixtures";
import {
  createShoppingItem,
  deleteShoppingItem,
  getShoppingHistory,
  getShoppingItems,
  setShoppingItemCompleted,
  shoppingItemFields,
  updateShoppingItem,
} from "../../integrations/shopping";
import type { ShoppingItem } from "../../integrations/shopping";
import { supabase } from "../../integrations/supabase/client";
import {
  loadShoppingHistory,
  mergeServerHistory,
  rememberShoppingCategory,
  rememberShoppingItem,
  saveShoppingHistory,
} from "../../lib/shoppingHistory";
import type { ShoppingHistoryItem } from "../../lib/shoppingHistory";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { categoriseShoppingItem } from "@homebase/core";
import { ShoppingContext } from "./ShoppingContext";
import type { ShoppingContextValue, ShoppingState, ShoppingSyncStatus } from "./ShoppingContext";
import { applyShoppingOperations, shoppingItemPatch, ShoppingOutbox } from "./shoppingOutbox";
import type { ShoppingOperation, ShoppingOperationInput } from "./shoppingOutbox";
import { indexedDbOutboxStorage, readShoppingSnapshot, writeShoppingSnapshot } from "./shoppingStorage";

function mergeCompletedHistory(history: ShoppingHistoryItem[], items: ShoppingItem[]) {
  return [...items]
    .filter((item) => item.completed && item.completedAt)
    .sort((left, right) => (left.completedAt ?? "").localeCompare(right.completedAt ?? ""))
    .reduce((current, item) => rememberShoppingItem(current, item, item.completedAt ?? undefined), history);
}

export function ShoppingProvider({ children }: { children: ReactNode }) {
  useDebugMount("ShoppingProvider");
  const { status, user } = useAuth();
  const { household } = useHousehold();
  const demo = status === "unconfigured";
  const householdId = household?.id ?? null;
  const signedIn = !demo && status === "signedIn" && Boolean(user) && householdId !== null;
  const [state, setState] = useState<ShoppingState>(demo ? "ready" : "loading");
  const [items, setItems] = useState<ShoppingItem[]>(demo ? initialShopping : []);
  const historyScope = householdId ?? (demo ? "demo" : "signed-out");
  const [history, setHistory] = useState(() => loadShoppingHistory(historyScope));
  const [loadedHistoryScope, setLoadedHistoryScope] = useState(historyScope);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [pending, setPending] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const loadingRef = useRef(false);
  const retryTimer = useRef<number | undefined>(undefined);

  const outbox = useMemo(
    () => (signedIn && householdId ? new ShoppingOutbox(indexedDbOutboxStorage(householdId)) : null),
    [householdId, signedIn],
  );

  useEffect(() => {
    if (loadedHistoryScope !== historyScope) {
      void Promise.resolve().then(() => { setHistory(loadShoppingHistory(historyScope)); setLoadedHistoryScope(historyScope); });
      return;
    }
    saveShoppingHistory(history, historyScope);
  }, [history, historyScope, loadedHistoryScope]);

  useEffect(() => {
    if (!outbox) return;
    const unsubscribe = outbox.subscribe((operations) => setPending(operations.length));
    void outbox.ready.then(() => setPending(outbox.pending.length));
    return unsubscribe;
  }, [outbox]);

  // The cached snapshot always reflects optimistic state, so a reload offline shows the latest list.
  useEffect(() => {
    if (!householdId || !signedIn || state !== "ready") return;
    void writeShoppingSnapshot({ householdId, items, syncedAt: new Date().toISOString() });
  }, [householdId, items, signedIn, state]);

  const load = useCallback(async (showLoading = false) => {
    if (!outbox || !householdId || loadingRef.current) return;
    loadingRef.current = true;
    if (showLoading) setState("loading");
    try {
      const [serverItems, serverHistory] = await Promise.all([
        getShoppingItems(householdId),
        getShoppingHistory(householdId).catch(() => null),
      ]);
      await outbox.ready;
      // Rebase changes that have not reached the server yet on top of the fresh list.
      const next = applyShoppingOperations(serverItems, outbox.pending);
      setItems(next);
      setHistory((current) => mergeCompletedHistory(serverHistory ? mergeServerHistory(serverHistory, current) : current, next));
      setState("ready");
      setError(null);
    } catch {
      const cached = await readShoppingSnapshot(householdId);
      await outbox.ready;
      if (cached) {
        const next = applyShoppingOperations(cached.items, outbox.pending);
        setItems(next);
        setHistory((current) => mergeCompletedHistory(current, next));
        setState("ready");
        setError("Offline: showing the list saved on this device. Changes will sync.");
      } else {
        setState((current) => current === "ready" ? current : "error");
        setError("The shopping list could not be loaded.");
      }
    } finally {
      loadingRef.current = false;
    }
  }, [householdId, outbox]);

  const execute = useCallback(async (operation: ShoppingOperation) => {
    if (!householdId || !user) throw new Error("Household is unavailable");
    switch (operation.kind) {
      case "create":
        await createShoppingItem(householdId, user, operation.itemId, operation.fields);
        return;
      case "update":
        if (Object.keys(operation.patch).length) await updateShoppingItem(householdId, operation.itemId, operation.patch);
        return;
      case "complete":
        await setShoppingItemCompleted(householdId, user, operation.itemId, operation.completedAt);
        return;
      case "delete":
        await deleteShoppingItem(householdId, operation.itemId);
    }
  }, [householdId, user]);

  const flushRef = useRef<() => Promise<void>>(async () => undefined);
  const flush = useCallback(async () => {
    if (!outbox) return;
    window.clearTimeout(retryTimer.current);
    if (!navigator.onLine) return;
    const result = await outbox.flush(execute);
    if (result.dropped.length) {
      setError(`${result.dropped.length === 1 ? "A change" : `${result.dropped.length} changes`} could not be saved and ${result.dropped.length === 1 ? "was" : "were"} undone.`);
    }
    if (result.status === "retry") {
      setRetrying(true);
      window.clearTimeout(retryTimer.current);
      retryTimer.current = window.setTimeout(() => void flushRef.current(), result.delayMs);
      return;
    }
    setRetrying(false);
    if (result.applied || result.dropped.length) void load(false);
  }, [execute, load, outbox]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(() => () => window.clearTimeout(retryTimer.current), [outbox]);

  useEffect(() => {
    if (!outbox || !householdId) return;
    let active = true;
    void Promise.all([readShoppingSnapshot(householdId), outbox.ready]).then(async ([cached]) => {
      if (!active) return;
      if (cached) {
        const next = applyShoppingOperations(cached.items, outbox.pending);
        setItems(next);
        setHistory((current) => mergeCompletedHistory(current, next));
        setState("ready");
      }
      await load(!cached);
      if (active) void flushRef.current();
    });
    return () => { active = false; };
  }, [householdId, load, outbox]);

  // Replay queued changes whenever the connection or the app comes back.
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      void flushRef.current().then(() => load(false));
    };
    const handleOffline = () => setOnline(false);
    const handleFocus = () => {
      if (document.visibilityState === "hidden") return;
      setOnline(navigator.onLine);
      void flushRef.current();
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleFocus);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleFocus);
    };
  }, [load]);

  useEffect(() => {
    const client = supabase;
    if (!client || !householdId || !signedIn) return;
    let refreshTimer: number | undefined;
    const channel = client.channel(`shopping:${householdId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "shopping_items",
          filter: `household_id=eq.${householdId}`,
        },
        () => {
          window.clearTimeout(refreshTimer);
          refreshTimer = window.setTimeout(() => void load(false), 120);
        },
      );
    channel.subscribe();
    return () => {
      window.clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [householdId, load, signedIn]);

  /** Applies a change locally at once, then (when signed in) stores it durably and syncs. */
  const mutate = useCallback(async (operation: ShoppingOperationInput) => {
    if (!demo && !outbox) throw new Error("Household is unavailable");
    setItems((current) => applyShoppingOperations(current, [operation]));
    if (!outbox) return;
    await outbox.enqueue(operation);
    void flush();
  }, [demo, flush, outbox]);

  const pendingChanges = outbox ? pending : 0;
  const syncStatus: ShoppingSyncStatus = pendingChanges === 0
    ? "synced"
    : !online || retrying ? "offline" : "syncing";

  const value = useMemo<ShoppingContextValue>(() => ({
    state,
    items,
    history,
    error,
    canWrite: demo || outbox !== null,
    pendingChanges,
    syncStatus,
    refresh: async () => {
      await flush();
      await load(true);
    },
    createItem: async (input) => {
      const fields = shoppingItemFields(input);
      if (!fields.title) return;
      if (fields.category === "Uncategorised") fields.category = categoriseShoppingItem(fields.title, history);
      await mutate({ kind: "create", itemId: crypto.randomUUID(), fields, createdAt: new Date().toISOString() });
    },
    updateItem: async (itemId, input) => {
      const item = items.find((candidate) => candidate.id === itemId);
      if (!item) return;
      const fields = shoppingItemFields(input);
      const patch = shoppingItemPatch(item, fields);
      if (!Object.keys(patch).length) return;
      if (patch.category) setHistory((current) => rememberShoppingCategory(current, fields.title, fields.category));
      await mutate({ kind: "update", itemId, patch });
    },
    deleteItem: async (itemId) => {
      await mutate({ kind: "delete", itemId });
    },
    toggleItem: async (itemId) => {
      const item = items.find((candidate) => candidate.id === itemId);
      if (!item) return;
      const completedAt = item.completed ? null : new Date().toISOString();
      await mutate({ kind: "complete", itemId, completedAt });
      if (completedAt) setHistory((current) => rememberShoppingItem(current, item, completedAt));
    },
  }), [demo, error, flush, history, items, load, mutate, outbox, pendingChanges, state, syncStatus]);

  return <ShoppingContext.Provider value={value}>{children}</ShoppingContext.Provider>;
}
