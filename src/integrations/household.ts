import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase/client";

export type HouseholdRole = "owner" | "adult";
export type HouseholdProfileKind = "adult" | "child";

export interface HouseholdRecord {
  travelEnabled?: boolean;
  travelBufferMinutes?: number;
  weekStart?: number;
  id: string;
  name: string;
  timezone: string;
  role: HouseholdRole;
  weatherLocation: HouseholdWeatherLocation | null;
}

export interface HouseholdWeatherLocation {
  name: string;
  latitude: number;
  longitude: number;
}

export interface HouseholdProfileRecord {
  id: string;
  householdId: string;
  linkedUserId: string | null;
  kind: HouseholdProfileKind;
  name: string;
  colour: string;
}

export interface HouseholdInvitationRecord {
  id: string;
  householdId: string;
  profileId: string | null;
  email: string;
  status: "pending" | "accepted" | "revoked";
  expiresAt: string;
}

export interface HouseholdSnapshot {
  household: HouseholdRecord;
  profiles: HouseholdProfileRecord[];
  invitations: HouseholdInvitationRecord[];
}

interface MembershipRow {
  household_id: string;
  role: HouseholdRole;
}

interface HouseholdRow {
  travel_enabled: boolean;
  travel_buffer_minutes: number;
  week_start: number;
  id: string;
  name: string;
  timezone: string;
  weather_location_name: string | null;
  weather_latitude: number | null;
  weather_longitude: number | null;
}

interface ProfileRow {
  id: string;
  household_id: string;
  linked_user_id: string | null;
  kind: HouseholdProfileKind;
  name: string;
  colour: string;
}

interface InvitationRow {
  id: string;
  household_id: string;
  profile_id: string | null;
  email: string;
  status: "pending" | "accepted" | "revoked";
  expires_at: string;
}

function requireClient() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

function mapProfile(row: ProfileRow): HouseholdProfileRecord {
  return {
    id: row.id,
    householdId: row.household_id,
    linkedUserId: row.linked_user_id,
    kind: row.kind,
    name: row.name,
    colour: row.colour,
  };
}

function mapInvitation(row: InvitationRow): HouseholdInvitationRecord {
  return {
    id: row.id,
    householdId: row.household_id,
    profileId: row.profile_id,
    email: row.email,
    status: row.status,
    expiresAt: row.expires_at,
  };
}

export async function getHouseholdSnapshot(user: User): Promise<HouseholdSnapshot> {
  const client = requireClient();
  const { data: membershipData, error: membershipError } = await client
    .from("household_members")
    .select("household_id, role")
    .eq("user_id", user.id)
    .single();
  if (membershipError || !membershipData) {
    throw membershipError ?? new Error("Household membership was not found");
  }
  const membership = membershipData as MembershipRow;

  const [householdResult, profilesResult, invitationsResult] = await Promise.all([
    client
      .from("households")
      .select(
        "id, name, timezone, week_start, weather_location_name, weather_latitude, weather_longitude, travel_enabled, travel_buffer_minutes",
      )
      .eq("id", membership.household_id)
      .single(),
    client
      .from("profiles")
      .select("id, household_id, linked_user_id, kind, name, colour")
      .eq("household_id", membership.household_id)
      .order("created_at"),
    client
      .from("household_invitations")
      .select("id, household_id, profile_id, email, status, expires_at")
      .eq("household_id", membership.household_id)
      .eq("status", "pending")
      .order("created_at"),
  ]);
  if (householdResult.error || !householdResult.data) {
    throw householdResult.error ?? new Error("Household was not found");
  }
  if (profilesResult.error) throw profilesResult.error;
  if (invitationsResult.error) throw invitationsResult.error;

  const household = householdResult.data as HouseholdRow;
  return {
    household: {
      id: household.id,
      name: household.name,
      timezone: household.timezone,
      weekStart: household.week_start,
      travelEnabled: household.travel_enabled,
      travelBufferMinutes: household.travel_buffer_minutes,
      role: membership.role,
      weatherLocation:
        household.weather_location_name !== null &&
          household.weather_latitude !== null &&
          household.weather_longitude !== null
          ? {
              name: household.weather_location_name,
              latitude: household.weather_latitude,
              longitude: household.weather_longitude,
            }
          : null,
    },
    profiles: ((profilesResult.data ?? []) as ProfileRow[]).map(mapProfile),
    invitations: ((invitationsResult.data ?? []) as InvitationRow[]).map(mapInvitation),
  };
}

export async function updateHouseholdWeatherLocation(
  householdId: string,
  location: HouseholdWeatherLocation | null,
) {
  const { error } = await requireClient()
    .from("households")
    .update({
      weather_location_name: location?.name ?? null,
      weather_latitude: location?.latitude ?? null,
      weather_longitude: location?.longitude ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", householdId);
  if (error) throw error;
}

export async function createHouseholdProfile(
  householdId: string,
  input: { name: string; kind: HouseholdProfileKind; colour: string },
) {
  const { data, error } = await requireClient()
    .from("profiles")
    .insert({
      household_id: householdId,
      name: input.name,
      kind: input.kind,
      colour: input.colour,
    })
    .select("id, household_id, linked_user_id, kind, name, colour")
    .single();
  if (error || !data) throw error ?? new Error("Profile was not created");
  return mapProfile(data as ProfileRow);
}

export async function updateHouseholdProfile(
  householdId: string,
  profileId: string,
  input: { name: string; kind: HouseholdProfileKind; colour: string },
) {
  const { data, error } = await requireClient()
    .from("profiles")
    .update({ name: input.name, kind: input.kind, colour: input.colour })
    .eq("household_id", householdId)
    .eq("id", profileId)
    .select("id, household_id, linked_user_id, kind, name, colour")
    .single();
  if (error || !data) throw error ?? new Error("Profile was not updated");
  return mapProfile(data as ProfileRow);
}

export async function deleteHouseholdProfile(householdId: string, profileId: string) {
  const { error } = await requireClient()
    .from("profiles")
    .delete()
    .eq("household_id", householdId)
    .eq("id", profileId);
  if (error) throw error;
}

export async function createHouseholdInvitation(
  householdId: string,
  userId: string,
  email: string,
  profileId?: string,
) {
  const { data, error } = await requireClient()
    .from("household_invitations")
    .insert({ household_id: householdId, profile_id: profileId || null, invited_by: userId, email: email.trim().toLowerCase() })
    .select("id, household_id, profile_id, email, status, expires_at")
    .single();
  if (error || !data) throw error ?? new Error("Invitation was not created");
  return mapInvitation(data as InvitationRow);
}

export async function revokeHouseholdInvitation(householdId: string, invitationId: string) {
  const { error } = await requireClient()
    .from("household_invitations")
    .update({ status: "revoked", updated_at: new Date().toISOString() })
    .eq("household_id", householdId)
    .eq("id", invitationId);
  if (error) throw error;
}
