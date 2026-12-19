export interface Ingredient {
  name: string;
  quantity: number | null;
  unit: string | null;
  note: string | null;
}

export interface Recipe {
  id: string;
  title: string;
  summary: string | null;
  servings: number;
  prepMinutes: number | null;
  cookMinutes: number | null;
  /** Meal prep: days cooked portions keep in the fridge. */
  fridgeDays: number | null;
  freezerFriendly: boolean;
  ingredients: Ingredient[];
  /** One step per line. */
  method: string | null;
  tags: string[];
  sourceUrl: string | null;
  /** A photo of the dish (an https link, usually the source page's own photo). */
  photoUrl: string | null;
  updatedAt: string;
}

export type RecipeDraft = Omit<Recipe, "id" | "updatedAt"> & { id?: string };

/** A line for the planner's shopping list. */
export interface ShoppingLine {
  title: string;
  quantity: number | null;
  unit: string | null;
  note: string | null;
  category: string;
}
