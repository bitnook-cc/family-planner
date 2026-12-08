import { useState } from "react";
import type { FormEvent } from "react";
import { ChevronRight, Mail, Trash2, UserPlus, Users, X } from "lucide-react";
import type { HouseholdProfileKind, HouseholdProfileRecord } from "../../integrations/household";
import { personStyle } from "../../components/people";
import { ModalBackdrop } from "../dashboard/ModalBackdrop";
import { useDialog } from "../../lib/useDialog";
import { useAuth } from "../auth/AuthContext";
import { ConfirmButton, SettingsCard, SettingsStatus } from "../settings/SettingsCard";
import { useHousehold } from "./HouseholdContext";

const profileColours = [
  { value: "#2f8cf0", name: "Sky" },
  { value: "#ff6a4d", name: "Coral" },
  { value: "#8b5cf6", name: "Violet" },
  { value: "#12b886", name: "Mint" },
  { value: "#e9a000", name: "Sunflower" },
  { value: "#ec4899", name: "Pink" },
  { value: "#0ea5b7", name: "Teal" },
  { value: "#5b5bd6", name: "Indigo" },
];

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
  colour: profileColours[0].value,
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

function initialOf(name: string) {
  return name.trim().charAt(0).toLocaleUpperCase() || "?";
}

function ProfileEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: ProfileDraft;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { createProfile, updateProfile, deleteProfile } = useHousehold();
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useDialog(onClose, saving);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.name.trim()) return;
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
      onSaved(draft.id ? "Profile updated." : "Profile added.");
    } catch {
      setError("The profile could not be saved.");
      setSaving(false);
    }
  }

  async function remove() {
    if (!draft.id) return;
    setSaving(true);
    setError(null);
    try {
      await deleteProfile(draft.id);
      onSaved(`${initial.name} was removed.`);
    } catch {
      setError("The profile could not be removed.");
      setSaving(false);
    }
  }

  return (
    <ModalBackdrop>
      <section
        aria-label={draft.id ? "Edit profile" : "Add profile"}
        aria-modal="true"
        className="event-dialog profile-editor"
        ref={dialogRef}
        role="dialog"
      >
        <div className="event-dialog-heading">
          <h2>{draft.id ? "Edit profile" : "Add profile"}</h2>
          <button aria-label="Close profile editor" disabled={saving} onClick={onClose} type="button">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={(event) => void save(event)}>
          <div className="dialog-body">
            <div className="profile-editor-preview" style={personStyle(draft.colour)}>
              <span aria-hidden="true" className="avatar lg">{initialOf(draft.name)}</span>
              <label className="field">
                <span>Name</span>
                <input maxLength={80} required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              </label>
            </div>
            <fieldset>
              <legend>Profile type</legend>
              <div className="segmented" role="group" aria-label="Profile type">
                {(["adult", "child"] as const).map((kind) => (
                  <button
                    aria-pressed={(draft.linked ? "adult" : draft.kind) === kind}
                    disabled={draft.linked}
                    key={kind}
                    onClick={() => setDraft({ ...draft, kind })}
                    type="button"
                  >
                    {kind === "adult" ? "Adult" : "Child"}
                  </button>
                ))}
              </div>
              {draft.linked ? <p className="field-hint">Linked to a Google account, so always an adult.</p> : null}
            </fieldset>
            <fieldset>
              <legend>Colour</legend>
              <div className="colour-swatches">
                {profileColours.map((colour) => (
                  <label className="colour-swatch" key={colour.value} style={personStyle(colour.value)} title={colour.name}>
                    <input
                      aria-label={colour.name}
                      checked={draft.colour === colour.value}
                      className="visually-hidden"
                      name="profile-colour"
                      onChange={() => setDraft({ ...draft, colour: colour.value })}
                      type="radio"
                      value={colour.value}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
            {error ? <p className="settings-error" role="alert">{error}</p> : null}
          </div>
          <div className="dialog-footer">
            {draft.id && !draft.linked ? (
              <ConfirmButton
                confirmLabel="Tap again to remove"
                disabled={saving}
                icon={<Trash2 size={17} aria-hidden="true" />}
                onConfirm={remove}
              >
                Remove profile
              </ConfirmButton>
            ) : null}
            <span className="spacer" />
            <button className="btn btn-secondary" disabled={saving} onClick={onClose} type="button">Cancel</button>
            <button className="btn" disabled={saving || !draft.name.trim()} type="submit">{saving ? "Saving…" : "Save profile"}</button>
          </div>
        </form>
      </section>
    </ModalBackdrop>
  );
}

export function HouseholdProfilesPanel() {
  const { status: authStatus } = useAuth();
  const { household, profiles, invitations, inviteAdult, revokeInvitation } = useHousehold();
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [email, setEmail] = useState("");
  const [invitedProfileId, setInvitedProfileId] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const unconfigured = authStatus === "unconfigured";

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim()) return;
    setSaving(true);
    setError(null);
    setMessage(null);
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
    <SettingsCard
      className="household-profiles-section"
      description={`Everyone in ${household?.name ?? "your household"}. Profiles become calendar columns.`}
      icon={<Users size={20} />}
      title="People" tone="accent"
      titleId="household-people-title"
      wide
    >
      <div className="list profile-list">
        {profiles.map((profile) => {
          const content = (
            <>
              <span aria-hidden="true" className="avatar lg" style={personStyle(profile.colour)}>{initialOf(profile.name)}</span>
              <span className="row-main">
                <span className="row-title">{profile.name}</span>
                <span className="row-meta">{profile.linkedUserId ? "Signs in with Google" : "Profile only"}</span>
              </span>
              <span className={`badge${profile.kind === "adult" ? " accent" : ""}`}>{profile.kind === "child" ? "Child" : "Adult"}</span>
            </>
          );
          return unconfigured ? (
            <div className="row profile-row" key={profile.id}>{content}</div>
          ) : (
            <button
              aria-label={`Edit ${profile.name}`}
              className="row profile-row"
              key={profile.id}
              onClick={() => setDraft(draftFor(profile))}
              type="button"
            >
              {content}
              <ChevronRight className="row-chevron" size={18} aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {unconfigured ? (
        <p className="settings-message">Connect Supabase to manage real household profiles.</p>
      ) : (
        <>
          <div className="settings-actions">
            <button className="btn btn-secondary" onClick={() => { setMessage(null); setDraft({ ...emptyDraft }); }} type="button">
              <UserPlus size={17} aria-hidden="true" />
              Add profile
            </button>
          </div>

          <div className="adult-invitations">
            <div className="settings-subheading">
              <Mail size={17} aria-hidden="true" />
              <h4>Invite another adult</h4>
            </div>
            <p className="settings-description">Their first Google sign-in with this email joins this household.</p>
            <form className="invite-form" onSubmit={(event) => void sendInvitation(event)}>
              <input aria-label="Adult email address" autoComplete="email" placeholder="name@example.com" required type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
              <select aria-label="Profile to promote" value={invitedProfileId} onChange={(event) => setInvitedProfileId(event.target.value)}>
                <option value="">As a new adult profile</option>
                {profiles.filter((profile) => !profile.linkedUserId).map((profile) => (
                  <option key={profile.id} value={profile.id}>As {profile.name}</option>
                ))}
              </select>
              <button className="btn" disabled={saving || !email.trim()} type="submit">Invite</button>
            </form>
            {invitations.length ? (
              <div className="list pending-invitations">
                {invitations.map((invitation) => (
                  <div className="row" key={invitation.id}>
                    <span className="row-main">
                      <span className="row-title">{invitation.email}</span>
                      <span className="row-meta">Pending{invitation.profileId ? " · will take over an existing profile" : ""}</span>
                    </span>
                    <button className="btn btn-ghost" onClick={() => void revokeInvitation(invitation.id)} type="button">Revoke</button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </>
      )}
      <SettingsStatus message={message} />
      <SettingsStatus error message={error} />
      {draft ? (
        <ProfileEditor
          initial={draft}
          onClose={() => setDraft(null)}
          onSaved={(text) => {
            setDraft(null);
            setMessage(text);
          }}
        />
      ) : null}
    </SettingsCard>
  );
}
