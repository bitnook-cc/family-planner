export { createHomebaseClient } from "./supabase";
export type { HomebaseClientOptions } from "./supabase";
export { shoppingCategories } from "./shopping/categories";
export { categoriseByKeyword, categoriseShoppingItem } from "./shopping/categorise";
export { findShoppingHistory, normalizeShoppingName } from "./shopping/names";
export type { ShoppingHistoryItem } from "./shopping/names";
export { parseSharedShoppingText, parseShoppingLine } from "./shopping/parsing";
export type { SharedShoppingLine } from "./shopping/parsing";
