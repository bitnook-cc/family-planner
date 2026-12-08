import type { CSSProperties } from "react";
import type { Profile, ProfileId } from "../data/fixtures";
import { useHousehold } from "../features/household/HouseholdContext";
import { profileOrHousehold, usePlannerProfiles } from "../features/household/profilePresentation";

/** Inline style that exposes a person's colour to CSS as --p. */
export function personStyle(colour: string | undefined): CSSProperties | undefined {
  return colour ? ({ "--p": colour } as CSSProperties) : undefined;
}

export function Avatar({ profile, size }: { profile: Pick<Profile, "name" | "initial" | "colour">; size?: "sm" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={`avatar${size ? ` ${size}` : ""}`}
      style={personStyle(profile.colour)}
      title={profile.name}
    >
      {profile.initial}
    </span>
  );
}

/** Overlapping avatars for the people on an item. Empty means the whole household. */
export function AvatarStack({ ids, size = "sm", max = 3 }: { ids: ProfileId[]; size?: "sm" | "lg"; max?: number }) {
  const { byId } = usePlannerProfiles();
  const people = (ids.length ? ids : ["family"]).map((id) => profileOrHousehold(byId, id));
  const shown = people.slice(0, max);
  return (
    <span className="avatar-stack" aria-label={people.map((person) => person.name).join(", ")} role="img">
      {shown.map((person) => <Avatar key={person.id} profile={person} size={size} />)}
      {people.length > max ? <span aria-hidden="true" className={`avatar ${size}`}>+{people.length - max}</span> : null}
    </span>
  );
}

/** First assigned person's colour, used to tint checks and accents. */
export function usePersonColour(ids: ProfileId[]) {
  const { byId } = usePlannerProfiles();
  return ids.length === 1 ? profileOrHousehold(byId, ids[0]).colour : undefined;
}

/**
 * Toggle chips for assigning household members. Each chip is a real checkbox so
 * it is keyboard and screen-reader friendly; nobody selected means "Household".
 */
export function PeoplePicker({
  selected,
  onChange,
  legend = "Who",
  hint = "Nobody selected means it’s for the whole household.",
}: {
  selected: string[];
  onChange: (profileIds: string[]) => void;
  legend?: string;
  hint?: string | null;
}) {
  const { profiles } = useHousehold();
  return (
    <fieldset className="people-field">
      <legend>{legend}</legend>
      <div className="people-picker">
        {profiles.map((profile) => {
          const checked = selected.includes(profile.id);
          return (
            <label className="people-chip" key={profile.id} style={personStyle(profile.colour)}>
              <input
                checked={checked}
                className="visually-hidden"
                onChange={(event) => onChange(event.target.checked
                  ? [...selected, profile.id]
                  : selected.filter((id) => id !== profile.id))}
                type="checkbox"
              />
              <span aria-hidden="true" className="avatar">{profile.name.trim().charAt(0).toLocaleUpperCase()}</span>
              {profile.name}
            </label>
          );
        })}
      </div>
      {hint ? <p className="field-hint">{hint}</p> : null}
    </fieldset>
  );
}
