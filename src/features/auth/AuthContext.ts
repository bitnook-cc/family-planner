import { createContext, useContext } from "react";
import type { User } from "@supabase/supabase-js";

export type AuthStatus = "unconfigured" | "loading" | "signedOut" | "signedIn";

export interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue>({
  status: "unconfigured",
  user: null,
  signInWithGoogle: async () => undefined,
  signOut: async () => undefined,
});

export function useAuth() {
  return useContext(AuthContext);
}
