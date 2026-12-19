#!/usr/bin/env node
/**
 * Adds the starter recipe collection (the demo's recipes) to a household in
 * the hosted Supabase database.
 *
 *   node scripts/seed-recipes.mjs                      # the only household, or a list to pick from
 *   node scripts/seed-recipes.mjs --household "Smith"  # by name or id
 *   node scripts/seed-recipes.mjs --dry-run            # show what would be added
 *
 * Uses SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF from the gitignored .env
 * (the same ones update-supabase.ps1 uses) and the Supabase Management API.
 * Recipes whose title the household already has are skipped, so it is safe to
 * run again. The recipes are credited to the household's creator.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const householdArg = (() => {
  const index = args.indexOf("--household");
  return index >= 0 ? args[index + 1] : undefined;
})();

if (args.includes("--help")) {
  console.log("Usage: node scripts/seed-recipes.mjs [--household <name or id>] [--dry-run]");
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

const literal = (text) => `'${String(text).replaceAll("'", "''")}'`;

// The recipes as one jsonb value, dollar-quoted so nothing in them needs escaping.
const starters = JSON.parse(readFileSync(join(root, "packages/core/src/recipes/starterRecipes.json"), "utf8"));
// The slug is only the demo's id; the database makes its own.
const json = JSON.stringify(starters, (key, value) => (key === "slug" ? undefined : value));
const quote = "$starter_recipes$";
if (json.includes(quote)) throw new Error("The recipes contain the SQL quote marker.");

const households = await query(`
  select h.id, h.name, count(r.id)::int as recipes
  from public.households h
  left join public.recipes r on r.household_id = h.id
  group by h.id
  order by h.created_at`, true);

const wanted = householdArg?.toLowerCase();
const matches = wanted
  ? households.filter((household) => household.id === wanted || household.name.toLowerCase() === wanted)
  : households;

if (matches.length !== 1) {
  console.log(wanted ? `No single household matches "${householdArg}".` : households.length ? "Pick a household with --household:" : "There are no households yet. Sign in to the planner and set one up first.");
  for (const household of households) console.log(`  ${household.name}  (${household.id}, ${household.recipes} recipes)`);
  process.exit(1);
}

const [household] = matches;
const selection = `
  from public.households h
  cross join jsonb_to_recordset(${quote}${json}${quote}::jsonb) as r(
    title text, summary text, servings integer, "prepMinutes" integer, "cookMinutes" integer,
    "fridgeDays" integer, "freezerFriendly" boolean, ingredients jsonb, method text, tags text[],
    "sourceUrl" text, "photoUrl" text
  )
  where h.id = ${literal(household.id)}
    and not exists (
      select 1 from public.recipes existing
      where existing.household_id = h.id and lower(existing.title) = lower(r.title)
    )`;

if (dryRun) {
  const rows = await query(`select r.title ${selection} order by r.title`, true);
  const skipped = starters.length - rows.length;
  console.log(`${household.name}: ${rows.length} of ${starters.length} starter recipes would be added${skipped ? `; ${skipped} are already there` : ""}.`);
  for (const row of rows) console.log(`  ${row.title}`);
  process.exit(0);
}

const added = await query(`
  insert into public.recipes (
    household_id, title, summary, servings, prep_minutes, cook_minutes, fridge_days,
    freezer_friendly, ingredients, method, tags, source_url, photo_url, created_by
  )
  select h.id, r.title, r.summary, r.servings, r."prepMinutes", r."cookMinutes", r."fridgeDays",
    coalesce(r."freezerFriendly", false), coalesce(r.ingredients, '[]'::jsonb), r.method,
    coalesce(r.tags, '{}'), r."sourceUrl", r."photoUrl", h.created_by
  ${selection}
  returning title`);

console.log(`${household.name}: added ${added.length} recipes; ${starters.length - added.length} were already there.`);
