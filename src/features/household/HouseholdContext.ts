import { createContext, useContext } from "react";
import type {
  HouseholdInvitationRecord,
  HouseholdProfileKind,
  HouseholdProfileRecord,
  HouseholdRecord,
  HouseholdWeatherLocation,
} from "../../integrations/household";

export type HouseholdState = "loading" | "ready" | "error";

export interface HouseholdContextValue {
  state: HouseholdState;
  household: HouseholdRecord | null;
  profiles: HouseholdProfileRecord[];
  invitations: HouseholdInvitationRecord[];
  error: string | null;
  createProfile: (input: {
    name: string;
    kind: HouseholdProfileKind;
    colour: string;
  }) => Promise<void>;
  updateProfile: (
    profileId: string,
    input: { name: string; kind: HouseholdProfileKind; colour: string },
  ) => Promise<void>;
  deleteProfile: (profileId: string) => Promise<void>;
  inviteAdult: (email: string, profileId?: string) => Promise<void>;
  revokeInvitation: (invitationId: string) => Promise<void>;
  updateWeatherLocation: (location: HouseholdWeatherLocation | null) => Promise<void>;
  refresh: () => Promise<void>;
}

export const HouseholdContext = createContext<HouseholdContextValue>({
  state: "ready",
  household: null,
  profiles: [],
  invitations: [],
  error: null,
  createProfile: async () => undefined,
  updateProfile: async () => undefined,
  deleteProfile: async () => undefined,
  inviteAdult: async () => undefined,
  revokeInvitation: async () => undefined,
  updateWeatherLocation: async () => undefined,
  refresh: async () => undefined,
});

export function useHousehold() {
  return useContext(HouseholdContext);
}
