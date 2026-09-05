import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { disablePushNotifications } from "../../integrations/pushNotifications";
import { isSupabaseConfigured, supabase } from "../../integrations/supabase/client";
import { AuthContext, useAuth } from "./AuthContext";
import type { AuthContextValue, AuthStatus } from "./AuthContext";
import { readLocal, writeLocal } from "../../lib/localCache";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(
    isSupabaseConfigured ? "loading" : "unconfigured",
  );
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    if (!supabase) return;

    let active = true;
    if (!navigator.onLine) {
      const cached = readLocal<User>("homebase:last-user");
      if (cached) void Promise.resolve().then(() => { if (active) { setUser(cached); setStatus("signedIn"); } });
    }
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (!data.session && !navigator.onLine && readLocal<User>("homebase:last-user")) return;
      setUser(data.session?.user ?? null);
      setStatus(data.session ? "signedIn" : "signedOut");
      if (data.session) writeLocal("homebase:last-user", data.session.user);
    }).catch(() => {
      if (!active) return;
      const cached = readLocal<User>("homebase:last-user");
      setUser(cached); setStatus(cached ? "signedIn" : "signedOut");
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session && !navigator.onLine && readLocal<User>("homebase:last-user")) return;
      setUser(session?.user ?? null);
      setStatus(session ? "signedIn" : "signedOut");
      if (session) writeLocal("homebase:last-user", session.user);
    });
    const validate = () => { void supabase!.auth.getSession().then(({ data }) => {
      if (!active) return;
      setUser(data.session?.user ?? null); setStatus(data.session ? "signedIn" : "signedOut");
      if (!data.session) localStorage.removeItem("homebase:last-user");
    }).catch(() => {
      // A connectivity event does not guarantee that the auth service is reachable.
      // Keep the cached read-only experience until a session can be checked.
    }); };
    window.addEventListener("online", validate);

    return () => {
      active = false;
      data.subscription.unsubscribe();
      window.removeEventListener("online", validate);
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      signInWithGoogle: async () => {
        if (!supabase) return;
        const redirectTo = new URL("/auth/callback", window.location.origin).toString();
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo },
        });
        if (error) throw error;
      },
      signOut: async () => {
        if (!supabase) return;
        localStorage.removeItem("homebase:last-user");
        localStorage.removeItem("homebase.picture-mode.v1");
        await disablePushNotifications().catch(() => {
          // Signing out must still succeed if the device is offline or push is unavailable.
        });
        const { error } = await supabase.auth.signOut({ scope: "local" });
        if (error) throw error;
      },
    }),
    [status, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function AuthBoundary({ children }: { children: ReactNode }) {
  const { status, signInWithGoogle } = useAuth();
  const [error, setError] = useState<string | null>(null);

  if (status === "unconfigured" || status === "signedIn") return children;

  if (status === "loading") {
    return (
      <main className="auth-screen" aria-live="polite">
        <div className="startup-loading" role="status">
          <div className="startup-wordmark" aria-label="Homebase">
            <img src="/homebase-mark.svg" alt="" />
            <span>homebase</span>
          </div>
          <span className="startup-spinner" aria-hidden="true" />
          <p>Opening your homebase…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="auth-wordmark" aria-label="Homebase">
          <img src="/homebase-mark.svg" alt="" />
          <span>homebase</span>
        </div>
        <p className="section-eyebrow">Family life, together</p>
        <h1>Your household, in one calm place.</h1>
        <p>Adults sign in with Google. Children use profiles managed by their household.</p>
        <button
          onClick={() => {
            setError(null);
            void signInWithGoogle().catch(() =>
              setError("Google sign-in could not be started. Please try again."),
            );
          }}
          type="button"
        >
          <span aria-hidden="true">G</span>
          Continue with Google
        </button>
        {error ? <p className="auth-error">{error}</p> : null}
      </section>
    </main>
  );
}
