#!/usr/bin/env node
/**
 * Publishes the curated recipe catalogue and recipe sets to the hosted
 * Supabase database. Households subscribe to sets in the planner or the
 * Recipes app. Recipes newly added to a set are copied to every subscriber
 * when this runs: a database trigger does it.
 *
 *   node scripts/publish-recipe-sets.mjs              # publish
 *   node scripts/publish-recipe-sets.mjs --dry-run    # show what would change
 *   node scripts/publish-recipe-sets.mjs --print-sql  # print the SQL (e.g. for a local database)
 *
 * The sources are in packages/core/src/recipes:
 *   starterRecipes.json and sets/*.json   the catalogue (recipes, keyed by slug)
 *   recipeSets.json                       the sets: id, title, description, recipe slugs
 *
 * Private sets, which only one household can see, are in the gitignored
 * private/recipe-sets/*.json: { household, id, title, description, recipes },
 * with the household's id and the full recipes. Use them for recipes that
 * aren't ours to share, such as ones from a cookbook the household owns.
 *
 * Uses SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF from the gitignored .env
 * and the Supabase Management API.
 *
 * Catalogue edits update the catalogue, but copies already made stay as
 * they are: households may have changed them. A recipe taken out of a set stays
 * with households that have it. A set missing from recipeSets.json is only
 * reported, never deleted, because deleting it would drop its subscriptions.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const folder = join(root, "packages/core/src/recipes");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const printSql = args.includes("--print-sql");

if (args.includes("--help")) {
  console.log("Usage: node scripts/publish-recipe-sets.mjs [--dry-run | --print-sql]");
  process.exit(0);
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const catalogue = [
  ...readJson(join(folder, "starterRecipes.json")),
  ...readdirSync(join(folder, "sets")).filter((name) => name.endsWith(".json")).sort().flatMap((name) => readJson(join(folder, "sets", name))),
];
const sets = readJson(join(folder, "recipeSets.json"));

const privateFolder = join(root, "private/recipe-sets");
for (const name of existsSync(privateFolder) ? readdirSync(privateFolder).filter((file) => file.endsWith(".json")).sort() : []) {
  const { household, recipes, ...set } = readJson(join(privateFolder, name));
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(household ?? "")) throw new Error(`${name} needs the id of the household it belongs to.`);
  catalogue.push(...recipes.map((recipe) => ({ ...recipe, privateTo: household })));
  sets.push({ ...set, privateTo: household, recipes: recipes.map((recipe) => recipe.slug) });
}

// Check the sources before touching the database.
const slugs = new Set();
for (const recipe of catalogue) {
  if (slugs.has(recipe.slug)) throw new Error(`The slug ${recipe.slug} is used twice.`);
  slugs.add(recipe.slug);
}
for (const set of sets) {
  for (const slug of set.recipes) if (!slugs.has(slug)) throw new Error(`${set.id} lists ${slug}, which isn't in the catalogue.`);
}

// Dollar-quoted, so nothing in the recipes needs escaping.
const quote = "$recipe_sets$";
const recipesJson = JSON.stringify(catalogue);
const setsJson = JSON.stringify(sets.map((set, index) => ({ ...set, position: index })));
if (recipesJson.includes(quote) || setsJson.includes(quote)) throw new Error("The sources contain the SQL quote marker.");

const recipeRows = `jsonb_to_recordset(${quote}${recipesJson}${quote}::jsonb) as r(
    slug text, title text, summary text, servings integer, "prepMinutes" integer, "cookMinutes" integer,
    "fridgeDays" integer, "freezerFriendly" boolean, ingredients jsonb, method text, tags text[],
    "sourceUrl" text, "photoUrl" text, "privateTo" uuid
  )`;
const setRows = `jsonb_to_recordset(${quote}${setsJson}${quote}::jsonb) as s(id text, title text, description text, position integer, recipes text[], "privateTo" uuid)`;
const itemRows = `(select s.id as set_id, item.slug as recipe_slug, item.position::integer as position
    from ${setRows}
    cross join lateral unnest(s.recipes) with ordinality as item(slug, position)) as i`;

const publish = `
insert into public.recipe_catalogue as c (
  slug, title, summary, servings, prep_minutes, cook_minutes, fridge_days, freezer_friendly,
  ingredients, method, tags, source_url, photo_url, private_to
)
select r.slug, r.title, r.summary, r.servings, r."prepMinutes", r."cookMinutes", r."fridgeDays",
  coalesce(r."freezerFriendly", false), coalesce(r.ingredients, '[]'::jsonb), r.method,
  coalesce(r.tags, '{}'), r."sourceUrl", r."photoUrl", r."privateTo"
from ${recipeRows}
on conflict (slug) do update set
  title = excluded.title, summary = excluded.summary, servings = excluded.servings,
  prep_minutes = excluded.prep_minutes, cook_minutes = excluded.cook_minutes, fridge_days = excluded.fridge_days,
  freezer_friendly = excluded.freezer_friendly, ingredients = excluded.ingredients, method = excluded.method,
  tags = excluded.tags, source_url = excluded.source_url, photo_url = excluded.photo_url, private_to = excluded.private_to, updated_at = now()
where (c.title, c.summary, c.servings, c.prep_minutes, c.cook_minutes, c.fridge_days, c.freezer_friendly,
       c.ingredients, c.method, c.tags, c.source_url, c.photo_url, c.private_to)
  is distinct from
      (excluded.title, excluded.summary, excluded.servings, excluded.prep_minutes, excluded.cook_minutes, excluded.fridge_days,
       excluded.freezer_friendly, excluded.ingredients, excluded.method, excluded.tags, excluded.source_url, excluded.photo_url, excluded.private_to);

insert into public.recipe_sets as t (id, title, description, position, private_to)
select s.id, s.title, s.description, s.position, s."privateTo" from ${setRows}
on conflict (id) do update set title = excluded.title, description = excluded.description, position = excluded.position, private_to = excluded.private_to, updated_at = now()
where (t.title, t.description, t.position, t.private_to) is distinct from (excluded.title, excluded.description, excluded.position, excluded.private_to);

delete from public.recipe_set_items existing
where existing.set_id in (select s.id from ${setRows})
  and not exists (select 1 from ${itemRows} where i.set_id = existing.set_id and i.recipe_slug = existing.recipe_slug);

update public.recipe_set_items existing set position = i.position
from ${itemRows}
where i.set_id = existing.set_id and i.recipe_slug = existing.recipe_slug and existing.position <> i.position;

-- New set members: the insert trigger copies them to every subscriber.
insert into public.recipe_set_items (set_id, recipe_slug, position)
select i.set_id, i.recipe_slug, i.position from ${itemRows}
on conflict (set_id, recipe_slug) do nothing;
`;

if (printSql) {
  console.log(`begin;\n${publish}\ncommit;`);
  process.exit(0);
}

function readEnv(name) {
  let text;
  try {
    text = readFileSync(join(root, ".env"), "utf8");
  } catch {
    throw new Error("Missing .env. Copy .env.example to .env and add the Supabase CLI credentials.");
  }
  let value;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith(`${name}=`)) value = trimmed.slice(name.length + 1).trim();
  }
  if (value && /^(["']).*\1$/.test(value)) value = value.slice(1, -1);
  if (!value || value.startsWith("<") || value.includes("your-")) throw new Error(`Missing ${name} in .env.`);
  return value;
}

const token = readEnv("SUPABASE_ACCESS_TOKEN");
const projectRef = readEnv("SUPABASE_PROJECT_REF");

async function query(sql, readOnly = false) {
  const response = await fetch(`https://api.supabase.com/v1/projects/${encodeURIComponent(projectRef)}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql, read_only: readOnly }),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Supabase answered ${response.status}: ${body.slice(0, 500)}`);
  return JSON.parse(body);
}

const summary = `
select s.id, s.title,
  (select count(*)::int from unnest(s.recipes) slug
    where not exists (select 1 from public.recipe_set_items x where x.set_id = s.id and x.recipe_slug = slug)) as new_recipes,
  (select count(*)::int from public.recipe_set_subscriptions sub where sub.set_id = s.id) as subscribers
from ${setRows}
order by s.position`;

const before = await query(summary, true);
const orphans = await query(`select id from public.recipe_sets where id not in (select s.id from ${setRows})`, true);

for (const set of before) {
  const subscribers = set.subscribers ? `, reaching ${set.subscribers} subscribed ${set.subscribers === 1 ? "household" : "households"}` : "";
  console.log(`${set.title}: ${set.new_recipes} new ${set.new_recipes === 1 ? "recipe" : "recipes"}${set.new_recipes ? subscribers : ""}`);
}
for (const orphan of orphans) console.log(`Note: the set ${orphan.id} is in the database but not in recipeSets.json or private/; it was left as it is.`);

if (dryRun) {
  console.log(`Dry run: ${catalogue.length} catalogue recipes and ${sets.length} sets checked; nothing was changed.`);
  process.exit(0);
}

await query(`begin;\n${publish}\ncommit;`);
console.log(`Published ${catalogue.length} catalogue recipes and ${sets.length} sets.`);
