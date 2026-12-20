import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Clock, CopyMinus, Library, Plus } from "lucide-react";
import { duplicateGroups } from "@homebase/core";
import type { Recipe, RecipeSet, RecipeSetItem, RecipeSetsSource, RecipeSetsState } from "@homebase/core";

const titleKey = (title: string) => title.trim().toLowerCase();
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function SetPhotos({ set }: { set: RecipeSet }) {
  const [failed, setFailed] = useState<string[]>([]);
  // Three photos from across the set, so sets that start alike still look different.
  const all = set.recipes.flatMap((recipe) => (recipe.photoUrl && !failed.includes(recipe.photoUrl) ? [recipe.photoUrl] : []));
  const photos = all.length <= 3 ? all : [0, 1, 2].map((index) => all[Math.floor((index * all.length) / 3 + all.length / 6)]);
  return (
    <div aria-hidden="true" className="recipe-set-photos">
      {photos.length ? photos.map((url) => (
        <img alt="" decoding="async" key={url} loading="lazy" onError={() => setFailed((current) => [...current, url])} referrerPolicy="no-referrer" src={url} />
      )) : <span className="recipe-set-photo-empty"><Library size={28} /></span>}
    </div>
  );
}

function ItemPhoto({ item }: { item: RecipeSetItem }) {
  const [failed, setFailed] = useState(false);
  return (
    <span aria-hidden="true" className="recipe-set-item-photo">
      {item.photoUrl && !failed
        ? <img alt="" decoding="async" loading="lazy" onError={() => setFailed(true)} referrerPolicy="no-referrer" src={item.photoUrl} />
        : <Library size={20} />}
    </span>
  );
}

const shownTags = (tags: string[]) => tags.filter((tag) => !["dinner", "lunch", "breakfast", "main"].includes(tag)).slice(0, 3);

/**
 * Curated recipe sets to subscribe to, and a tidy-up for duplicate recipes.
 * With `openSetId`, shows that set's recipes instead: which are already in
 * the library, an Add button for the others, and Subscribe for the lot.
 * Subscribing copies a set's recipes into the household's own, skipping ones
 * it already has; recipes added to the set later arrive by themselves.
 */
export function RecipeSets({ source, recipes, onChanged, canWrite = true, openSetId = null, onOpenSet, onOpenRecipe }: {
  source: RecipeSetsSource;
  /** The household's recipes, to show what's new and find duplicates. */
  recipes: Recipe[];
  /** Called after recipes were added or removed, so the list can reload. */
  onChanged: () => void;
  canWrite?: boolean;
  /** The set whose recipes are shown, or null for all sets. */
  openSetId?: string | null;
  /** Opens a set's page (the app routes to it). Without it, sets can't be opened. */
  onOpenSet?: (setId: string) => void;
  /** Opens a recipe from the household's library. */
  onOpenRecipe?: (recipeId: string) => void;
}) {
  const [state, setState] = useState<RecipeSetsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Shown where the action was: in the set's card, or by the duplicates.
  const [message, setMessage] = useState<{ key: string; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setState(await source.load());
      setError(null);
    } catch {
      setError("Recipe sets couldn't be loaded. Check your connection and try again.");
    }
  }, [source]);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  // Opening a set (or going back) starts at the top, not where the last list was scrolled to.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = top.current?.closest(".recipe-sets-page, .recipes-page") ?? top.current;
    page?.scrollIntoView?.({ block: "start" });
  }, [openSetId]);

  // Title → the household's recipe, as the server links them.
  const owned = useMemo(() => new Map(recipes.map((recipe) => [titleKey(recipe.title), recipe.id])), [recipes]);
  const duplicates = useMemo(() => duplicateGroups(recipes), [recipes]);
  const extraCopies = duplicates.reduce((count, group) => count + group.length - 1, 0);

  const run = async (key: string, action: () => Promise<string>) => {
    setBusy(key);
    setMessage(null);
    try {
      setMessage({ key, text: await action() });
      onChanged();
      await load();
    } catch {
      setMessage({ key, text: "That didn't work. Check your connection and try again." });
    } finally {
      setBusy(null);
    }
  };

  const subscribe = (set: RecipeSet) => run(set.id, async () => {
    const added = await source.subscribe(set.id);
    return added
      ? `Added ${plural(added, "recipe")} from ${set.title}. New ones will arrive by themselves.`
      : `Subscribed to ${set.title}. You already had all of its recipes.`;
  });
  const unsubscribe = (set: RecipeSet) => run(set.id, async () => {
    await source.unsubscribe(set.id);
    return `Unsubscribed from ${set.title}. Its recipes stay in your collection.`;
  });
  const add = (item: RecipeSetItem) => run(`recipe:${item.slug}`, async () => {
    await source.addRecipe(item.slug);
    return `Added ${item.title} to your recipes.`;
  });
  const merge = () => run("duplicates", async () => {
    const removed = await source.mergeDuplicates();
    return removed ? `Removed ${plural(removed, "duplicate recipe")}.` : "No duplicates left.";
  });

  const setActions = (set: RecipeSet) => (
    <div className="recipe-set-actions">
      {state?.subscribed.includes(set.id) ? (
        <>
          <span className="badge recipe-set-subscribed"><Check size={14} aria-hidden="true" />Subscribed</span>
          <button aria-label={`Unsubscribe from ${set.title}`} className="btn btn-ghost" disabled={!canWrite || busy !== null} onClick={() => void unsubscribe(set)} type="button">
            Unsubscribe
          </button>
        </>
      ) : (
        <button aria-label={`Subscribe to ${set.title}`} className="btn" disabled={!canWrite || busy !== null} onClick={() => void subscribe(set)} type="button">
          {busy === set.id ? "Adding…" : "Subscribe"}
        </button>
      )}
    </div>
  );

  const openSet = openSetId ? state?.sets.find((set) => set.id === openSetId) ?? null : null;
  if (openSetId) {
    if (error) return <p className="auth-error" role="alert">{error}</p>;
    if (!state) return <p className="recipe-sets-intro" role="status">Loading recipe set…</p>;
    if (!openSet) return <p className="recipe-sets-intro" role="status">This recipe set no longer exists.</p>;
    const have = openSet.recipes.filter((item) => owned.has(titleKey(item.title))).length;
    const recipeMessage = message?.key.startsWith("recipe:") ? message : null;
    return (
      <div className="recipe-sets recipe-set-page" ref={top}>
        <section className="card recipe-set-card recipe-set-hero" aria-labelledby="recipe-set-title">
          <SetPhotos set={openSet} />
          <div className="recipe-set-copy">
            <h2 id="recipe-set-title">{openSet.title}</h2>
            {openSet.description ? <p>{openSet.description}</p> : null}
            <p className="recipe-set-meta">
              {plural(openSet.recipes.length, "recipe")} · {have === openSet.recipes.length ? "you have them all" : `${have} in your library`}
            </p>
            <p className="recipe-sets-intro">
              Add the recipes you like one by one, or subscribe to get them all, along with the ones we add to this set later.
            </p>
          </div>
          {message?.key === openSet.id ? <p className="recipe-sets-message" role="status">{message.text}</p> : null}
          {setActions(openSet)}
        </section>
        {recipeMessage ? <p className="recipe-sets-message" role="status">{recipeMessage.text}</p> : null}
        <ul className="recipe-set-items" aria-label={`Recipes in ${openSet.title}`}>
          {openSet.recipes.map((item) => {
            const recipeId = owned.get(titleKey(item.title));
            const tags = shownTags(item.tags);
            return (
              <li className="card recipe-set-item" key={item.slug}>
                <ItemPhoto item={item} />
                <div className="recipe-set-item-copy">
                  {recipeId && onOpenRecipe ? (
                    <button className="recipe-set-item-title" onClick={() => onOpenRecipe(recipeId)} type="button">{item.title}</button>
                  ) : <span className="recipe-set-item-title">{item.title}</span>}
                  {item.summary ? <p className="recipe-set-item-summary">{item.summary}</p> : null}
                  {item.minutes != null || tags.length ? (
                    <p className="recipe-set-item-meta">
                      {item.minutes != null ? <span><Clock size={13} aria-hidden="true" />{item.minutes} min</span> : null}
                      {tags.map((tag) => <span className="recipe-set-item-tag" key={tag}>{tag}</span>)}
                    </p>
                  ) : null}
                </div>
                {recipeId ? (
                  <span className="badge recipe-set-owned"><Check size={14} aria-hidden="true" />In your library</span>
                ) : (
                  <button aria-label={`Add ${item.title}`} className="btn btn-secondary recipe-set-add" disabled={!canWrite || busy !== null} onClick={() => void add(item)} type="button">
                    <Plus size={16} aria-hidden="true" />{busy === `recipe:${item.slug}` ? "Adding…" : "Add"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return (
    <div className="recipe-sets" ref={top}>
      <p className="recipe-sets-intro">
        Open a set to see its recipes and add the ones you like, or subscribe to add them all. Recipes we add to a set you subscribe to later appear by themselves.
        Recipes you already have aren't added twice, and you can edit or delete any of them.
      </p>
      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      {!state && !error ? <p className="recipe-sets-intro" role="status">Loading recipe sets…</p> : null}
      {state ? (
        <ul className="recipe-set-grid" aria-label="Recipe sets">
          {state.sets.map((set) => {
            const fresh = set.recipes.filter((recipe) => !owned.has(titleKey(recipe.title))).length;
            return (
              <li className="card recipe-set-card" key={set.id}>
                <SetPhotos set={set} />
                <div className="recipe-set-copy">
                  <h2>{set.title}</h2>
                  {set.description ? <p>{set.description}</p> : null}
                  <p className="recipe-set-meta">
                    {plural(set.recipes.length, "recipe")}
                    {fresh && fresh < set.recipes.length ? ` · ${fresh} new for you` : ""}
                    {!fresh && set.recipes.length ? " · you have them all" : ""}
                  </p>
                </div>
                {message?.key === set.id ? <p className="recipe-sets-message" role="status">{message.text}</p> : null}
                <div className="recipe-set-card-actions">
                  {onOpenSet ? (
                    <button aria-label={`See the recipes in ${set.title}`} className="btn btn-ghost" onClick={() => onOpenSet(set.id)} type="button">
                      See recipes<ArrowRight size={16} aria-hidden="true" />
                    </button>
                  ) : null}
                  {setActions(set)}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {extraCopies ? (
        <section className="card recipe-duplicates" aria-labelledby="recipe-duplicates-title">
          <div className="recipe-set-copy">
            <h2 id="recipe-duplicates-title"><CopyMinus size={18} aria-hidden="true" />{plural(extraCopies, "duplicate recipe")}</h2>
            <p>
              {duplicates.slice(0, 4).map((group) => group[0].title).join(", ")}
              {duplicates.length > 4 ? ` and ${duplicates.length - 4} more` : ""} {duplicates.length === 1 ? "appears" : "appear"} more than once.
              Merging keeps one of each and moves planned meals over to it.
            </p>
          </div>
          <button className="btn btn-secondary" disabled={!canWrite || busy !== null} onClick={() => void merge()} type="button">
            {busy === "duplicates" ? "Merging…" : "Merge duplicates"}
          </button>
        </section>
      ) : null}
      {message?.key === "duplicates" ? <p className="recipe-sets-message" role="status">{message.text}</p> : null}
    </div>
  );
}
