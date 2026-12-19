import { useCallback, useEffect, useMemo, useState } from "react";
import { debugCaller, debugLog, useDebugChange, useDebugMount } from "../../lib/debug";
import type { ReactNode } from "react";
import {
  createHouseholdInvitation,
  createHouseholdProfile,
  deleteHouseholdProfile,
  getHouseholdSnapshot,
  revokeHouseholdInvitation,
  updateHouseholdWeatherLocation,
  updateHouseholdProfile,
} from "../../integrations/household";
import type {
  HouseholdInvitationRecord,
  HouseholdProfileRecord,
  HouseholdRecord,
} from "../../integrations/household";
import { profiles as demoProfiles } from "../../data/fixtures";
import { useAuth } from "../auth/AuthContext";
import { HouseholdContext } from "./HouseholdContext";
import { readLocal, writeLocal } from "../../lib/localCache";
import type { HouseholdSnapshot } from "../../integrations/household";
import type { HouseholdContextValue, HouseholdState } from "./HouseholdContext";

const demoHousehold: HouseholdRecord = {
  id: "demo-household",
  name: "Family household",
  timezone: "Australia/Sydney",
  role: "owner",
  weatherLocation: null,
};

const demoHouseholdProfiles: HouseholdProfileRecord[] = Object.values(demoProfiles)
  .filter((profile) => profile.id !== "family")
  .map((profile, index) => ({
    id: profile.id,
    householdId: demoHousehold.id,
    linkedUserId: index < 2 ? profile.id : null,
    kind: index < 2 ? "adult" : "child",
    name: profile.name,
    colour: profile.colour,
  }));

export function HouseholdProvider({ children }: { children: ReactNode }) {
  useDebugMount("HouseholdProvider");
  const { status, user } = useAuth();
  const demo = status === "unconfigured";
  const [state, setState] = useState<HouseholdState>(demo ? "ready" : "loading");
  const [household, setHousehold] = useState<HouseholdRecord | null>(demo ? demoHousehold : null);
  const [profiles, setProfiles] = useState<HouseholdProfileRecord[]>(
    demo ? demoHouseholdProfiles : [],
  );
  const [invitations, setInvitations] = useState<HouseholdInvitationRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const applySnapshot = useCallback((snapshot: Awaited<ReturnType<typeof getHouseholdSnapshot>>) => {
    setHousehold(snapshot.household);
    setProfiles(snapshot.profiles);
    setInvitations(snapshot.invitations);
    setError(null);
    setState("ready");
    if (user) writeLocal(`homebase:bootstrap:${user.id}`, snapshot);
  }, [user]);

  const refresh = useCallback(async () => {
    if (!user || status !== "signedIn") return;
    debugLog("household", "refresh", debugCaller());
    setState("loading");
    try {
      applySnapshot(await getHouseholdSnapshot(user));
    } catch {
      const cached = readLocal<HouseholdSnapshot>(`homebase:bootstrap:${user.id}`);
      if (cached) { applySnapshot(cached); setError("Offline: showing cached household settings."); return; }
      setError("Household information could not be loaded.");
      setState("error");
    }
  }, [applySnapshot, status, user]);

  useEffect(() => {
    if (!user || status !== "signedIn") return;
    let active = true;
    const cached = readLocal<HouseholdSnapshot>(`homebase:bootstrap:${user.id}`);
    void Promise.resolve().then(() => { if (active && cached) applySnapshot(cached); });
    void getHouseholdSnapshot(user)
      .then((snapshot) => {
        if (active) applySnapshot(snapshot);
      })
      .catch(() => {
        if (!active) return;
        if (cached) { setError("Offline: showing cached household settings."); return; }
        setError("Household information could not be loaded.");
        setState("error");
      });
    return () => {
      active = false;
    };
  }, [applySnapshot, status, user]);

  useEffect(() => {
    const reload = () => void refresh();
    window.addEventListener("online", reload);
    return () => window.removeEventListener("online", reload);
  }, [refresh]);

  useEffect(() => {
    if (user && household && state === "ready") writeLocal(`homebase:bootstrap:${user.id}`, { household, profiles, invitations });
  }, [household, invitations, profiles, state, user]);

  useDebugChange("household.state", state);
  useDebugChange("household.id", household?.id ?? null);

  const value = useMemo<HouseholdContextValue>(
    () => ({
      state,
      household,
      profiles,
      invitations,
      error,
      refresh,
      createProfile: async (input) => {
        if (!household) throw new Error("Household is unavailable");
        const profile = await createHouseholdProfile(household.id, input);
        setProfiles((current) => [...current, profile]);
      },
      updateProfile: async (profileId, input) => {
        if (!household) throw new Error("Household is unavailable");
        const profile = await updateHouseholdProfile(household.id, profileId, input);
        setProfiles((current) => current.map((item) => (item.id === profile.id ? profile : item)));
      },
      deleteProfile: async (profileId) => {
        if (!household) throw new Error("Household is unavailable");
        await deleteHouseholdProfile(household.id, profileId);
        setProfiles((current) => current.filter((profile) => profile.id !== profileId));
      },
      inviteAdult: async (email, profileId) => {
        if (!household || !user) throw new Error("Household is unavailable");
        const invitation = await createHouseholdInvitation(household.id, user.id, email, profileId);
        setInvitations((current) => [...current, invitation]);
      },
      revokeInvitation: async (invitationId) => {
        if (!household) throw new Error("Household is unavailable");
        await revokeHouseholdInvitation(household.id, invitationId);
        setInvitations((current) => current.filter((item) => item.id !== invitationId));
      },
      updateWeatherLocation: async (location) => {
        if (!household) throw new Error("Household is unavailable");
        if (!demo) await updateHouseholdWeatherLocation(household.id, location);
        setHousehold((current) => current ? { ...current, weatherLocation: location } : current);
      },
    }),
    [demo, error, household, invitations, profiles, refresh, state, user],
  );

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}
