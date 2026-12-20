import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CopyMinus, Library } from "lucide-react";
import { duplicateGroups } from "@homebase/core";
import type { Recipe, RecipeSet, RecipeSetsSource, RecipeSetsState } from "@homebase/core";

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

/**
 * Curated recipe sets to subscribe to, and a tidy-up for duplicate recipes.
 * Subscribing copies a set's recipes into the household's own, skipping ones
 * it already has; recipes added to the set later arrive by themselves.
 */
export function RecipeSets({ source, recipes, onChanged, canWrite = true }: {
  source: RecipeSetsSource;
  /** The household's recipes, to show what's new and find duplicates. */
  recipes: Recipe[];
  /** Called after recipes were added or removed, so the list can reload. */
  onChanged: () => void;
  canWrite?: boolean;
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

  const owned = useMemo(() => new Set(recipes.map((recipe) => titleKey(recipe.title))), [recipes]);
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
  const merge = () => run("duplicates", async () => {
    const removed = await source.mergeDuplicates();
    return removed ? `Removed ${plural(removed, "duplicate recipe")}.` : "No duplicates left.";
  });

  return (
    <div className="recipe-sets">
      <p className="recipe-sets-intro">
        Subscribe to a set to add its recipes to your collection. When recipes are added to a set later, they appear by themselves.
        Recipes you already have aren't added twice, and you can edit or delete any of them.
      </p>
      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      {!state && !error ? <p className="recipe-sets-intro" role="status">Loading recipe sets…</p> : null}
      {state ? (
        <ul className="recipe-set-grid" aria-label="Recipe sets">
          {state.sets.map((set) => {
            const subscribed = state.subscribed.includes(set.id);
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
                <div className="recipe-set-actions">
                  {subscribed ? (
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
