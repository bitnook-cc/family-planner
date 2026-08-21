import { createContext, useContext } from "react";
import type { ShoppingItem, ShoppingItemInput } from "../../integrations/shopping";
import type { ShoppingHistoryItem } from "../../lib/shoppingHistory";

export type ShoppingState = "loading" | "ready" | "error";

export interface ShoppingContextValue {
  state: ShoppingState;
  items: ShoppingItem[];
  history: ShoppingHistoryItem[];
  error: string | null;
  canWrite: boolean;
  refresh: () => Promise<void>;
  createItem: (input: ShoppingItemInput) => Promise<void>;
  updateItem: (itemId: string, input: ShoppingItemInput) => Promise<void>;
  deleteItem: (itemId: string) => Promise<void>;
  toggleItem: (itemId: string) => Promise<void>;
}

export const ShoppingContext = createContext<ShoppingContextValue>({
  state: "ready",
  items: [],
  history: [],
  error: null,
  canWrite: true,
  refresh: async () => undefined,
  createItem: async () => undefined,
  updateItem: async () => undefined,
  deleteItem: async () => undefined,
  toggleItem: async () => undefined,
});

export function useShopping() {
  return useContext(ShoppingContext);
}
