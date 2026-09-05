import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { initialShopping } from "../../data/fixtures";
import {
  createShoppingItem,
  deleteShoppingItem,
  getShoppingItems,
  setShoppingItemCompleted,
  updateShoppingItem,
} from "../../integrations/shopping";
import type { ShoppingItem, ShoppingItemInput } from "../../integrations/shopping";
import { supabase } from "../../integrations/supabase/client";
import {
  loadShoppingHistory,
  rememberShoppingItem,
  saveShoppingHistory,
} from "../../lib/shoppingHistory";
import type { ShoppingHistoryItem } from "../../lib/shoppingHistory";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "../household/HouseholdContext";
import { ShoppingContext } from "./ShoppingContext";
import type { ShoppingContextValue, ShoppingState } from "./ShoppingContext";
import { readShoppingSnapshot, writeShoppingSnapshot } from "./shoppingStorage";

function mergeCompletedHistory(history: ShoppingHistoryItem[], items: ShoppingItem[]) {
  return [...items]
    .filter((item) => item.completed)
    .sort((left, right) => (left.completedAt ?? "").localeCompare(right.completedAt ?? ""))
    .reduce((current, item) => rememberShoppingItem(current, item), history);
}

function demoItem(input: ShoppingItemInput): ShoppingItem {
  return {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    quantity: input.quantity ?? null,
    unit: input.unit?.trim() || null,
    category: input.category?.trim() || "Uncategorised",
    note: input.note?.trim() || null,
    completed: false,
    completedAt: null,
    createdAt: new Date().toISOString(),
  };
}

export function ShoppingProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const { household } = useHousehold();
  const demo = status === "unconfigured";
  const [state, setState] = useState<ShoppingState>(demo ? "ready" : "loading");
  const [items, setItems] = useState<ShoppingItem[]>(demo ? initialShopping : []);
  const historyScope = household?.id ?? (demo ? "demo" : "signed-out");
  const [history, setHistory] = useState(() => loadShoppingHistory(historyScope));
  const [loadedHistoryScope, setLoadedHistoryScope] = useState(historyScope);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const loadingRef = useRef(false);

  useEffect(() => {
    if (loadedHistoryScope !== historyScope) {
      void Promise.resolve().then(() => { setHistory(loadShoppingHistory(historyScope)); setLoadedHistoryScope(historyScope); });
      return;
    }
    saveShoppingHistory(history, historyScope);
  }, [history, historyScope, loadedHistoryScope]);

  const applyItems = useCallback((nextItems: ShoppingItem[]) => {
    setItems(nextItems);
    setHistory((current) => mergeCompletedHistory(current, nextItems));
    setState("ready");
    setError(null);
    if (household) {
      void writeShoppingSnapshot({
        householdId: household.id,
        items: nextItems,
        syncedAt: new Date().toISOString(),
      });
    }
  }, [household]);

  const load = useCallback(async (showLoading = false) => {
    if (!household || !user || status !== "signedIn" || loadingRef.current) return;
    loadingRef.current = true;
    if (showLoading) setState("loading");
    try {
      applyItems(await getShoppingItems(household.id));
    } catch {
      const cached = await readShoppingSnapshot(household.id);
      if (cached) {
        setItems(cached.items);
        setHistory((current) => mergeCompletedHistory(current, cached.items));
        setState("ready");
        setError("Offline: showing the last cached shopping list.");
      } else {
        setState("error");
        setError("The shopping list could not be loaded.");
      }
    } finally {
      loadingRef.current = false;
    }
  }, [applyItems, household, status, user]);

  useEffect(() => {
    if (demo || !household || !user || status !== "signedIn") return;
    let active = true;
    void readShoppingSnapshot(household.id).then((cached) => {
      if (!active) return;
      if (cached) {
        setItems(cached.items);
        setHistory((current) => mergeCompletedHistory(current, cached.items));
        setState("ready");
      }
      return load(!cached);
    });
    return () => { active = false; };
  }, [demo, household, load, status, user]);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      void load(false);
    };
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [load]);

  useEffect(() => {
    const client = supabase;
    if (!client || !household || status !== "signedIn") return;
    let refreshTimer: number | undefined;
    const channel = client.channel(`shopping:${household.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "shopping_items",
          filter: `household_id=eq.${household.id}`,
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
  }, [household, load, status]);

  const requireScope = useCallback(() => {
    if (!household || !user) throw new Error("Household is unavailable");
    if (!navigator.onLine) throw new Error("Shopping changes need an internet connection");
    return { household, user };
  }, [household, user]);

  const value = useMemo<ShoppingContextValue>(() => ({
    state,
    items,
    history,
    error,
    canWrite: demo || online,
    refresh: () => load(true),
    createItem: async (input) => {
      if (demo) {
        setItems((current) => [...current, demoItem(input)]);
        return;
      }
      const scope = requireScope();
      await createShoppingItem(scope.household.id, scope.user, input);
      await load(false);
    },
    updateItem: async (itemId, input) => {
      if (demo) {
        setItems((current) => current.map((item) => item.id === itemId ? {
          ...item,
          title: input.title.trim(),
          quantity: input.quantity ?? null,
          unit: input.unit?.trim() || null,
          category: input.category?.trim() || "Uncategorised",
          note: input.note?.trim() || null,
        } : item));
        return;
      }
      const scope = requireScope();
      await updateShoppingItem(scope.household.id, itemId, input);
      await load(false);
    },
    deleteItem: async (itemId) => {
      if (demo) {
        setItems((current) => current.filter((item) => item.id !== itemId));
        return;
      }
      const scope = requireScope();
      await deleteShoppingItem(scope.household.id, itemId);
      await load(false);
    },
    toggleItem: async (itemId) => {
      const item = items.find((candidate) => candidate.id === itemId);
      if (!item) return;
      const completed = !item.completed;
      if (demo) {
        setItems((current) => current.map((candidate) => candidate.id === itemId ? {
          ...candidate,
          completed,
          completedAt: completed ? new Date().toISOString() : null,
        } : candidate));
        if (completed) setHistory((current) => rememberShoppingItem(current, item));
        return;
      }
      const scope = requireScope();
      await setShoppingItemCompleted(scope.household.id, scope.user, itemId, completed);
      setItems((current) => current.map((candidate) => candidate.id === itemId ? {
        ...candidate,
        completed,
        completedAt: completed ? new Date().toISOString() : null,
      } : candidate));
      if (completed) setHistory((current) => rememberShoppingItem(current, item));
      await load(false);
    },
  }), [demo, error, history, items, load, online, requireScope, state]);

  return <ShoppingContext.Provider value={value}>{children}</ShoppingContext.Provider>;
}
