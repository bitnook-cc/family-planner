import { useMemo } from "react";
import { profiles as fixtureProfiles } from "../../data/fixtures";
import type { Profile } from "../../data/fixtures";
import type { HouseholdProfileRecord } from "../../integrations/household";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "./HouseholdContext";

export const householdProfile: Profile = {
  id: "family",
  name: "Household",
  initial: "H",
  colour: "#8a6929",
  tint: "#f5ead0",
};

export function tintForColour(colour: string) {
  const hex = colour.replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(hex)) return "#eef1ee";
  const channels = [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16));
  return `rgb(${channels.map((channel) => Math.round(channel + (255 - channel) * 0.84)).join(", ")})`;
}

export function presentProfile(profile: HouseholdProfileRecord): Profile {
  return {
    id: profile.id,
    name: profile.name,
    initial: profile.name.trim().charAt(0).toLocaleUpperCase() || "?",
    colour: profile.colour,
    tint: tintForColour(profile.colour),
  };
}

export function usePlannerProfiles() {
  const { status } = useAuth();
  const { profiles } = useHousehold();

  return useMemo(() => {
    const members = status === "unconfigured"
      ? Object.values(fixtureProfiles).filter((profile) => profile.id !== "family")
      : profiles.map(presentProfile);
    const byId: Record<string, Profile> = { family: householdProfile };
    for (const profile of members) byId[profile.id] = profile;
    return { members, byId };
  }, [profiles, status]);
}

export function profileOrHousehold(byId: Record<string, Profile>, id?: string) {
  return (id && byId[id]) || byId.family || householdProfile;
}
