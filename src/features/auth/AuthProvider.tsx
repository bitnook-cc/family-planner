import { useEffect, useMemo, useState } from "react";
import { debugLog, useDebugChange, useDebugMount } from "../../lib/debug";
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
      debugLog("auth", `initial session ${data.session ? "found" : "missing"}`);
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

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      debugLog("auth", `event ${event}`, { hasSession: Boolean(session), online: navigator.onLine });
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

  useDebugMount("AuthProvider");
  useDebugChange("auth.status", status);
  useDebugChange("auth.user", user?.id ?? null);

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

function BrandMark() {
  return (
    <div className="brand-lockup" aria-label="Homebase" role="img">
      <img src="/homebase-mark.svg" alt="" />
      <span aria-hidden="true">homebase</span>
    </div>
  );
}

function GoogleG() {
  return (
    <svg aria-hidden="true" className="google-g" height="20" viewBox="0 0 48 48" width="20">
      <path d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z" fill="#FFC107" />
      <path d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" fill="#FF3D00" />
      <path d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" fill="#4CAF50" />
      <path d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" fill="#1976D2" />
    </svg>
  );
}

export function AuthBoundary({ children }: { children: ReactNode }) {
  const { status, signInWithGoogle } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  useDebugChange("auth screen", status === "unconfigured" || status === "signedIn" ? "app" : status);

  if (status === "unconfigured" || status === "signedIn") return children;

  if (status === "loading") {
    return (
      <main className="auth-screen" aria-live="polite">
        <div className="startup-loading" role="status">
          <BrandMark />
          <span className="spinner" aria-hidden="true" />
          <p>Opening your homebase…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="auth-title">
        <BrandMark />
        <h1 id="auth-title">Your family’s week, in one calm place.</h1>
        <p>Calendar, tasks, shopping and reminders on the wall and on your phone.</p>
        <button
          className="google-button"
          disabled={starting}
          onClick={() => {
            setError(null);
            setStarting(true);
            void signInWithGoogle().catch(() => {
              setStarting(false);
              setError("Google sign-in could not be started. Please try again.");
            });
          }}
          type="button"
        >
          <GoogleG />
          Continue with Google
        </button>
        <p className="auth-footnote">Adults sign in with Google. Children use profiles in the household.</p>
        {error ? <p className="auth-error" role="alert">{error}</p> : null}
      </section>
    </main>
  );
}
