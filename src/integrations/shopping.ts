import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase/client";

export const shoppingCategories = [
  "Produce",
  "Bakery",
  "Dairy",
  "Meat & seafood",
  "Pantry",
  "Frozen",
  "Household",
  "Personal care",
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

function requireClient() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

function itemPayload(input: ShoppingItemInput) {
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

export async function getShoppingItems(householdId: string): Promise<ShoppingItem[]> {
  const { data, error } = await requireClient()
    .from("shopping_items")
    .select("id, title, quantity, unit, category, note, completed_at, created_at")
    .eq("household_id", householdId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as ShoppingItemRow[]).map(toShoppingItem);
}

export async function createShoppingItem(
  householdId: string,
  user: User,
  input: ShoppingItemInput,
) {
  const { error } = await requireClient().from("shopping_items").insert({
    household_id: householdId,
    created_by: user.id,
    ...itemPayload(input),
  });
  if (error) throw error;
}

export async function updateShoppingItem(
  householdId: string,
  itemId: string,
  input: ShoppingItemInput,
) {
  const { error } = await requireClient().from("shopping_items").update({
    ...itemPayload(input),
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
  user: User,
  itemId: string,
  completed: boolean,
) {
  const { error } = await requireClient().from("shopping_items").update({
    completed_at: completed ? new Date().toISOString() : null,
    completed_by: completed ? user.id : null,
    updated_at: new Date().toISOString(),
  }).eq("household_id", householdId).eq("id", itemId);
  if (error) throw error;
}
