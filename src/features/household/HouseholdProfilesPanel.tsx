import { useState } from "react";
import type { FormEvent } from "react";
import { Mail, Pencil, Trash2, UserPlus, Users, X } from "lucide-react";
import type { HouseholdProfileKind, HouseholdProfileRecord } from "../../integrations/household";
import { useAuth } from "../auth/AuthContext";
import { useHousehold } from "./HouseholdContext";
import { tintForColour } from "./profilePresentation";

const profileColours = ["#2f776e", "#bb684c", "#705a9f", "#b27a22", "#3276a8", "#a94f77"];

interface ProfileDraft {
  id?: string;
  name: string;
  kind: HouseholdProfileKind;
  colour: string;
  linked: boolean;
}

const emptyDraft: ProfileDraft = {
  name: "",
  kind: "child",
  colour: profileColours[0],
  linked: false,
};

function draftFor(profile: HouseholdProfileRecord): ProfileDraft {
  return {
    id: profile.id,
    name: profile.name,
    kind: profile.kind,
    colour: profile.colour,
    linked: Boolean(profile.linkedUserId),
  };
}

export function HouseholdProfilesPanel() {
  const { status: authStatus } = useAuth();
  const {
    household,
    profiles,
    invitations,
    createProfile,
    updateProfile,
    deleteProfile,
    inviteAdult,
    revokeInvitation,
  } = useHousehold();
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [email, setEmail] = useState("");
  const [invitedProfileId, setInvitedProfileId] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unconfigured = authStatus === "unconfigured";

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft?.name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const input = {
        name: draft.name.trim(),
        kind: draft.linked ? "adult" as const : draft.kind,
        colour: draft.colour,
      };
      if (draft.id) await updateProfile(draft.id, input);
      else await createProfile(input);
      setMessage(draft.id ? "Profile updated." : "Profile added.");
      setDraft(null);
    } catch {
      setError("The profile could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await inviteAdult(email, invitedProfileId || undefined);
      setEmail("");
      setInvitedProfileId("");
      setMessage("Invitation recorded. Email delivery is not connected yet.");
    } catch {
      setError("The invitation could not be created. That email may already have a pending invite.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel settings-section household-profiles-section">
      <div className="settings-section-heading">
        <span><Users size={21} aria-hidden="true" /></span>
        <div>
          <p className="section-eyebrow">{household?.name ?? "Household"}</p>
          <h3>People and profiles</h3>
        </div>
      </div>
      <p>Profiles appear as calendar columns and can be assigned to events.</p>

      <div className="household-profile-list">
        {profiles.map((profile) => (
          <article className="household-profile-row" key={profile.id}>
            <span
              className="profile-avatar"
              style={{ backgroundColor: tintForColour(profile.colour), color: profile.colour }}
            >
              {profile.name.trim().charAt(0).toLocaleUpperCase()}
            </span>
            <div>
              <strong>{profile.name}</strong>
              <span>{profile.kind === "child" ? "Child profile" : profile.linkedUserId ? "Adult account" : "Adult profile"}</span>
            </div>
            {!unconfigured ? (
              <div className="household-profile-actions">
                <button aria-label={`Edit ${profile.name}`} onClick={() => setDraft(draftFor(profile))} type="button">
                  <Pencil size={16} aria-hidden="true" />
                </button>
                {!profile.linkedUserId ? (
                  <button
                    aria-label={`Delete ${profile.name}`}
                    onClick={() => {
                      setError(null);
                      void deleteProfile(profile.id).catch(() => setError("The profile could not be deleted."));
                    }}
                    type="button"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ) : null}
          </article>
        ))}
      </div>

      {!unconfigured ? (
        <>
          {draft ? (
            <form className="profile-editor" onSubmit={(event) => void saveProfile(event)}>
              <div className="profile-editor-heading">
                <strong>{draft.id ? "Edit profile" : "Add profile"}</strong>
                <button aria-label="Close profile editor" onClick={() => setDraft(null)} type="button">
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
              <label>
                <span>Name</span>
                <input maxLength={80} required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              </label>
              <label>
                <span>Profile type</span>
                <select disabled={draft.linked} value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as HouseholdProfileKind })}>
                  <option value="child">Child</option>
                  <option value="adult">Adult</option>
                </select>
              </label>
              <fieldset className="profile-colours">
                <legend>Colour</legend>
                {profileColours.map((colour) => (
                  <label key={colour} style={{ backgroundColor: colour }} title={colour}>
                    <input checked={draft.colour === colour} name="profile-colour" onChange={() => setDraft({ ...draft, colour })} type="radio" value={colour} />
                  </label>
                ))}
              </fieldset>
              <button disabled={saving} type="submit">{saving ? "Saving…" : "Save profile"}</button>
            </form>
          ) : (
            <button className="secondary-button" onClick={() => setDraft({ ...emptyDraft })} type="button">
              <UserPlus size={17} aria-hidden="true" />
              Add profile
            </button>
          )}

          <div className="adult-invitations">
            <h4>Invite another adult</h4>
            <p>Their first sign-in with this email will join this household instead of creating a new one.</p>
            <form onSubmit={(event) => void sendInvitation(event)}>
              <Mail size={18} aria-hidden="true" />
              <div className="adult-invitation-fields">
                <input aria-label="Adult email address" autoComplete="email" placeholder="adult@example.com" required type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
                <select aria-label="Profile to promote" value={invitedProfileId} onChange={(event) => setInvitedProfileId(event.target.value)}>
                  <option value="">Create a new adult profile</option>
                  {profiles.filter((profile) => !profile.linkedUserId).map((profile) => (
                    <option key={profile.id} value={profile.id}>Promote {profile.name}'s profile</option>
                  ))}
                </select>
              </div>
              <button disabled={saving || !email.trim()} type="submit">Invite</button>
            </form>
            {invitations.length ? (
              <div className="pending-invitations">
                {invitations.map((invitation) => (
                  <div key={invitation.id}>
                    <span><strong>{invitation.email}</strong> · pending{invitation.profileId ? " profile promotion" : ""}</span>
                    <button onClick={() => void revokeInvitation(invitation.id)} type="button">Revoke</button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </>
      ) : <p className="settings-message">Connect Supabase to manage real household profiles.</p>}
      {message ? <p className="settings-message" role="status">{message}</p> : null}
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
    </section>
  );
}
