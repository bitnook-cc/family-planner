import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { createHomebaseClient } from "@homebase/core";
import { createDemoStore } from "./data/demoStore";
import { createHouseholdStore } from "./data/householdStore";
import type { RecipeStore } from "./data/types";
import { SessionContext } from "./sessionContext";
import type { SessionState, SessionValue } from "./sessionContext";

const client = createHomebaseClient({
  url: import.meta.env.VITE_SUPABASE_URL,
  publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
});

/**
 * Signs in with the same Google account and Supabase project as the planner,
 * then works on that account's household. Without a backend it runs the demo.
 */
export function SessionProvider({ children, store }: { children: ReactNode; store?: RecipeStore }) {
  const [session, setSession] = useState<Session | null | undefined>(client ? undefined : null);
  const [household, setHousehold] = useState<{ userId: string; householdId: string } | { userId: string; error: string } | null>(null);

  useEffect(() => {
    if (!client) return;
    void client.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = client.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!client || !userId) return;
    let active = true;
    void client.from("household_members").select("household_id").eq("user_id", userId).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error || !data) setHousehold({ userId, error: "Your account has no household yet. Open the planner once to set it up." });
      else setHousehold({ userId, householdId: (data as { household_id: string }).household_id });
    });
    return () => { active = false; };
  }, [userId]);

  const state = useMemo<SessionState>(() => {
    if (store) return { status: "ready", store };
    if (!client) return { status: "ready", store: createDemoStore() };
    if (session === undefined) return { status: "loading" };
    if (!session) return { status: "signedOut" };
    if (!household || household.userId !== session.user.id) return { status: "loading" };
    if ("error" in household) return { status: "error", message: household.error };
    return { status: "ready", store: createHouseholdStore(client, household.householdId, session.user.id) };
  }, [store, session, household]);

  const value = useMemo<SessionValue>(() => ({
    state,
    signIn: async () => {
      if (!client) return;
      const redirectTo = new URL("/auth/callback", window.location.origin).toString();
      const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
      if (error) throw error;
    },
    signOut: async () => {
      await client?.auth.signOut();
    },
  }), [state]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
