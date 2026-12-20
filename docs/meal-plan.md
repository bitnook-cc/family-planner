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

## Meals tab

Two sub-tabs, with feature parity with the standalone Recipes app (which stays as its own app):

- **Plan** (`/meals`, `?week=YYYY-MM-DD` for other weeks): seven days from Monday, with previous and
  next week. Each day shows its planned meals by breakfast, lunch, dinner and snack; a linked meal
  shows its recipe's current name and opens it. Each entry can be removed. "Add" on a day searches
  the recipes, takes free text, or **Browse recipes** opens the Recipes sub-tab to pick one for that
  day (`/meals/recipes?for=YYYY-MM-DD`), coming back to the week afterwards.
  **"Shop for this week"** collects the ingredients of every planned recipe still to come that
  week (from today on, for the current week; scaled to each entry's servings, merged, in the chosen
  units) and opens the add-to-shopping list: grouped by aisle like the shopping list, with
  select all/none, and items already on the list start unticked.
- **Recipes** (`/meals/recipes`, `?recipe=<id>` opens one): the household's recipes as photo cards
  with umlaut-tolerant search, tag filters and **New recipe**. A recipe shows its photo, times,
  tags, ingredients with a servings stepper, the method and its source, with **Add to plan**,
  **Add to shopping**, **Edit** and **Delete** (tap twice; planned meals keep their title).
  The **Sets** button (and, with no recipes yet, **Browse recipe sets**) opens the recipe sets.
- **Recipe sets** (`/meals/recipes/sets`, `/sets` in the Recipes app): curated collections to
  subscribe to (see below).
- **Editor** (`/meals/recipes/new`, `/meals/recipes/<id>/edit`): the same form as the Recipes app,
  shared from `@homebase/ui` (`RecipeForm`), as is the units setting (`UnitSettings`,
  `useUnitSystem`): metric by default, US customary or as written, chosen per device under
  Settings → Recipe units.

## Recipe sets

Curated sets (Meal prep favourites, One pot and one pan, Austrian classics, Indian batch cooking,
Quick weeknights, Vegetarian) that a household subscribes to in either app (`RecipeSets` from
`@homebase/ui`).

- **A set's page** (`/meals/recipes/sets/<set>`, `/sets/<set>` in the Recipes app) lists its
  recipes with photo, summary, time and tags. Recipes the household already has are marked **In
  your library** and open from there; the others have **Add**, which copies just that one
  (`add_catalogue_recipe`, which also brings back a recipe the household deleted).
- **Subscribing** copies the set's recipes into the household's own collection, where they can be
  edited or deleted like any other recipe.
- **Recipes added to a set later** reach every subscriber by themselves: a trigger on
  `recipe_set_items` copies them on publish.
- **No duplicates:**
  - A copy remembers its catalogue slug (`recipes.catalogue_slug`), so nothing is added twice.
  - A recipe the household already has under the same title is linked instead of copied.
  - A copy the household deletes stays deleted (`recipe_catalogue_removals`). Subscribing to the
    set again brings it back.
- **Unsubscribing** stops new recipes from arriving; the copies stay.
- **Merge duplicates** (on the sets page, when there are any) keeps one recipe per title (a set
  copy first, then the most recently edited), moves planned meals over to it and deletes the rest
  (`merge_duplicate_recipes`).

The sets are curated in the repo, in `packages/core/src/recipes`:

- `starterRecipes.json` and `sets/*.json` hold the catalogue.
- `recipeSets.json` lists each set's recipe slugs.
- `starterRecipes.test.ts` checks every catalogue recipe and that every slug in a set exists.

`pnpm recipes:publish` (`scripts/publish-recipe-sets.mjs`, see the README) publishes them to the
database. The demo reads the same files directly and keeps its subscriptions in the browser.

Editing a catalogue recipe updates the catalogue but not the copies households already have.

## Dashboard widget

A **Meals** widget (2 × 2 when added) lists what's planned from today onwards: today's meals first,
then the next days, as many as fit ("+N more"). Each line opens its recipe in the Meals tab. With nothing planned it
offers "Plan meals". It isn't on the default layout; add it in Customize.

## Demo mode

Without Supabase, the planner's demo has the starter collection as its recipes and a few planned
meals this week; changes stay in memory, like the demo shopping list.

## Out of scope for now

- Planning from the Recipes app (it gains it easily later: same table).
- Leftover tracking from `fridgeDays` ("cooked Sunday, eat by Thursday").
