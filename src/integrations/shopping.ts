import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase/client";

export const shoppingCategories = [
  "Produce",
  "Bakery",
  "Dairy",
  "Meat & seafood",
  "Pantry",
  "Frozen",
  "Drinks",
  "Household",
  "Personal care",
  "Baby",
  "Pets",
  "Other",
  "Uncategorised",
] as const;

export interface ShoppingItem {
  id: string;
  title: string;
  quantity: number | null;
  unit: string | null;
  category: string;
  note: string | null;
  completed: boolean;
  completedAt: string | null;
  createdAt: string;
}

export interface ShoppingItemInput {
  title: string;
  quantity?: number | null;
  unit?: string;
  category?: string;
  note?: string;
}

/** Normalised, editable fields of an item. Updates send only the fields that changed (last write wins per field). */
export interface ShoppingItemFields {
  title: string;
  quantity: number | null;
  unit: string | null;
  category: string;
  note: string | null;
}

export type ShoppingItemPatch = Partial<ShoppingItemFields>;

/** A row of the household-wide purchase history (written server-side when an item is ticked). */
export interface ShoppingHistoryRecord {
  normalizedName: string;
  displayName: string;
  category: string;
  lastQuantity: number | null;
  lastUnit: string | null;
  lastNote: string | null;
  timesBought: number;
  lastBoughtAt: string | null;
}

interface ShoppingItemRow {
  id: string;
  title: string;
  quantity: number | null;
  unit: string | null;
  category: string;
  note: string | null;
  completed_at: string | null;
  created_at: string;
}

interface ShoppingHistoryRow {
  normalized_name: string;
  display_name: string;
  category: string;
  last_quantity: number | string | null;
  last_unit: string | null;
  last_note: string | null;
  times_bought: number;
  last_bought_at: string | null;
}

function requireClient() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

export function shoppingItemFields(input: ShoppingItemInput): ShoppingItemFields {
  return {
    title: input.title.trim(),
    quantity: input.quantity ?? null,
    unit: input.unit?.trim() || null,
    category: input.category?.trim() || "Uncategorised",
    note: input.note?.trim() || null,
  };
}

function toShoppingItem(row: ShoppingItemRow): ShoppingItem {
  return {
    id: row.id,
    title: row.title,
    quantity: row.quantity === null ? null : Number(row.quantity),
    unit: row.unit,
    category: row.category,
    note: row.note,
    completed: row.completed_at !== null,
    completedAt: row.completed_at,
    createdAt: row.created_at,
  };
}

function isDuplicateKey(error: unknown) {
  return Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "23505");
}

export async function getShoppingItems(householdId: string): Promise<ShoppingItem[]> {
  const { data, error } = await requireClient()
    .from("shopping_items")
    .select("id, title, quantity, unit, category, note, completed_at, created_at")
    .eq("household_id", householdId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as ShoppingItemRow[]).map(toShoppingItem);
}

export async function getShoppingHistory(householdId: string): Promise<ShoppingHistoryRecord[]> {
  const { data, error } = await requireClient()
    .from("shopping_item_history")
    .select("normalized_name, display_name, category, last_quantity, last_unit, last_note, times_bought, last_bought_at")
    .eq("household_id", householdId)
    .order("last_bought_at", { ascending: false, nullsFirst: false })
    .limit(500);
  if (error) throw error;
  return ((data ?? []) as ShoppingHistoryRow[]).map((row) => ({
    normalizedName: row.normalized_name,
    displayName: row.display_name,
    category: row.category,
    lastQuantity: row.last_quantity === null ? null : Number(row.last_quantity),
    lastUnit: row.last_unit,
    lastNote: row.last_note,
    timesBought: row.times_bought,
    lastBoughtAt: row.last_bought_at,
  }));
}

/** Inserts with a client-generated id; a replay of an insert that already landed is treated as success. */
export async function createShoppingItem(
  householdId: string,
  user: Pick<User, "id">,
  itemId: string,
  fields: ShoppingItemFields,
) {
  const { error } = await requireClient().from("shopping_items").insert({
    id: itemId,
    household_id: householdId,
    created_by: user.id,
    ...fields,
  });
  if (error && !isDuplicateKey(error)) throw error;
}

/** Patches only the given fields. Updating an item that was removed elsewhere is a harmless no-op. */
export async function updateShoppingItem(
  householdId: string,
  itemId: string,
  patch: ShoppingItemPatch,
) {
  const { error } = await requireClient().from("shopping_items").update({
    ...patch,
    updated_at: new Date().toISOString(),
  }).eq("household_id", householdId).eq("id", itemId);
  if (error) throw error;
}

export async function deleteShoppingItem(householdId: string, itemId: string) {
  const { error } = await requireClient().from("shopping_items").delete()
    .eq("household_id", householdId).eq("id", itemId);
  if (error) throw error;
}

export async function setShoppingItemCompleted(
  householdId: string,
  user: Pick<User, "id">,
  itemId: string,
  completedAt: string | null,
) {
  const { error } = await requireClient().from("shopping_items").update({
    completed_at: completedAt,
    completed_by: completedAt ? user.id : null,
    updated_at: new Date().toISOString(),
  }).eq("household_id", householdId).eq("id", itemId);
  if (error) throw error;
}
