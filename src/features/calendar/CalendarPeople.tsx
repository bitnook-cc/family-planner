import { personStyle } from "../../components/people";
import { useHousehold } from "../household/HouseholdContext";

/** Avatar chips answering "whose calendar is this?". */
export function PeopleChips({
  label,
  selected,
  disabled = false,
  onChange,
}: {
  label: string;
  selected: string[];
  disabled?: boolean;
  onChange: (profileIds: string[]) => void;
}) {
  const { profiles } = useHousehold();
  if (!profiles.length) return null;
  return (
    <div className="people-picker calendar-people" role="group" aria-label={label}>
      {profiles.map((profile) => (
        <label className="people-chip" key={profile.id} style={personStyle(profile.colour)}>
          <input
            checked={selected.includes(profile.id)}
            className="visually-hidden"
            disabled={disabled}
            onChange={(event) => onChange(event.target.checked
              ? [...selected, profile.id]
              : selected.filter((id) => id !== profile.id))}
            type="checkbox"
          />
          <span aria-hidden="true" className="avatar">{profile.name.trim().charAt(0).toLocaleUpperCase()}</span>
          {profile.name}
        </label>
      ))}
    </div>
  );
}

/** Small overlapping avatars for the people a calendar belongs to. */
export function PeopleDots({ profileIds }: { profileIds: string[] }) {
  const { profiles } = useHousehold();
  const people = profiles.filter((profile) => profileIds.includes(profile.id));
  if (!people.length) return null;
  return (
    <span className="avatar-stack" aria-label={people.map((person) => person.name).join(", ")} role="img">
      {people.map((person) => (
        <span aria-hidden="true" className="avatar sm" key={person.id} style={personStyle(person.colour)}>
          {person.name.trim().charAt(0).toLocaleUpperCase()}
        </span>
      ))}
    </span>
  );
}
