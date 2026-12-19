# Meal plan

The planner gets a **Meals** tab and a **Meals** dashboard widget. The household's recipes (kept in
the Recipes app) can be browsed in the planner, put on a weekly meal plan, and their ingredients sent
to the shopping list. The Recipes app stays the place to write and edit recipes.

## Data

One new table, `public.meal_plan_entries`, in the shared Supabase project:

| Column | Notes |
|---|---|
| `id`, `household_id` | Household-owned like every other table; RLS lets household members read and write. |
| `day` | The date it's eaten. |
| `meal` | `breakfast`, `lunch`, `dinner` or `snack`. |
| `recipe_id` | Optional link to a recipe of the same household. Deleting the recipe keeps the entry (the link is cleared). |
| `title` | What's on the plan: the recipe's title, or free text such as "Leftovers" or "Pizza night". |
| `servings` | How many it's cooked for; scales the shopping list. |
| `note` | Optional, e.g. "double batch, freeze half". |

Several entries per day and meal are allowed (a main and a side). Entries are realtime, so the plan
updates on every screen in the household, including a wall display.

## Meals tab (`/meals`)

Two views, switched at the top:

- **Week** (default): seven days from Monday, with previous and next week. Each day shows its planned
  meals by breakfast, lunch, dinner and snack. Tapping an entry opens its recipe; each entry can be
  removed. "Add" on a day picks a recipe or takes free text.
  **"Shop for this week"** collects the ingredients of every planned recipe still to come that
  week (from today on, for the current week; scaled to each entry's servings, merged, converted to
  metric) and opens the add-to-shopping list: grouped by aisle like the shopping list, with
  select all/none, and items already on the list start unticked.
- **Recipes**: the household's recipes as photo cards with the Recipes app's search (umlaut-tolerant)
  and tag filters. Opening one shows the photo, times, ingredients with a servings stepper, and the
  method, with two actions: **Add to plan** (day, meal and servings) and **Add to shopping**.
  When the Recipes app is configured (`VITE_RECIPES_URL`), "Edit in Recipes" links to it; with no
  recipes yet, the tab points there to add or import the starter collection.

## Dashboard widget

A **Meals** widget (2 × 2 when added) lists what's planned from today onwards: today's meals first,
then the next days, as many as fit ("+N more"). Each line opens the Meals tab. With nothing planned it
offers "Plan meals". It isn't on the default layout; add it in Customize.

## Demo mode

Without Supabase, the planner's demo has the starter collection as its recipes and a few planned
meals this week; changes stay in memory, like the demo shopping list.

## Out of scope for now

- Planning from the Recipes app (it gains it easily later: same table).
- Leftover tracking from `fridgeDays` ("cooked Sunday, eat by Thursday").
- A units setting in the planner; amounts show in metric.
