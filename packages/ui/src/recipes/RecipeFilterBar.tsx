import { useMemo } from "react";
import { filterGroups, hasFilters, noFilters, quickMinutes, tagLabel } from "@homebase/core";
import type { Recipe, RecipeFilters, TagGroupId } from "@homebase/core";

/**
 * The filters under a recipe search: Quick and Freezes toggles, then a
 * dropdown per tag type in use (meal, cuisine, protein, …).
 */
export function RecipeFilterBar({ recipes, filters, onChange }: {
  recipes: Recipe[];
  filters: RecipeFilters;
  onChange: (filters: RecipeFilters) => void;
}) {
  const groups = useMemo(() => filterGroups(recipes), [recipes]);
  const setTag = (group: TagGroupId, tag: string) => onChange({ ...filters, tags: { ...filters.tags, [group]: tag || undefined } });

  return (
    <div className="recipe-filters" role="group" aria-label="Filter recipes">
      <button aria-pressed={filters.quick} className="chip" onClick={() => onChange({ ...filters, quick: !filters.quick })} title={`${quickMinutes} minutes or less`} type="button">
        Quick
      </button>
      <button aria-pressed={filters.freezes} className="chip" onClick={() => onChange({ ...filters, freezes: !filters.freezes })} type="button">
        Freezes
      </button>
      {groups.map((group) => {
        const value = filters.tags[group.id] ?? "";
        return (
          <select
            aria-label={group.label}
            className={`recipe-filter-select${value ? " active" : ""}`}
            key={group.id}
            onChange={(event) => setTag(group.id, event.target.value)}
            value={value}
          >
            <option value="">{group.label}</option>
            {group.options.map((option) => <option key={option.tag} value={option.tag}>{tagLabel(option.tag)} ({option.count})</option>)}
          </select>
        );
      })}
      {hasFilters(filters) ? <button className="recipe-filters-clear" onClick={() => onChange(noFilters)} type="button">Clear filters</button> : null}
    </div>
  );
}
