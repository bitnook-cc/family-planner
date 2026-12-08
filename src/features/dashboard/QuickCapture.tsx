import { ModalBackdrop } from "./ModalBackdrop";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { BellRing, CalendarPlus, CircleCheckBig, Plus, ShoppingBasket, X } from "lucide-react";
import { useGoogleCalendar } from "../calendar/GoogleCalendarContext";
import { useAuth } from "../auth/AuthContext";
import { useDialog } from "../../lib/useDialog";

export type CaptureKind = "event" | "task" | "shopping" | "reminder";

const options: Array<{ kind: CaptureKind; label: string; hint: string; icon: LucideIcon }> = [
  { kind: "event", label: "Calendar event", hint: "Saved to Google Calendar", icon: CalendarPlus },
  { kind: "task", label: "Task or routine", hint: "One-off, repeating or a checklist", icon: CircleCheckBig },
  { kind: "shopping", label: "Shopping item", hint: "Add to the shared list", icon: ShoppingBasket },
  { kind: "reminder", label: "Reminder", hint: "Sounds an alarm at a set time", icon: BellRing },
];

function CaptureMenu({ onSelect, onClose }: { onSelect: (kind: CaptureKind) => void; onClose: () => void }) {
  const ref = useDialog(onClose);
  const { connection } = useGoogleCalendar();
  const { status } = useAuth();
  const canAddEvents = status === "unconfigured" || Boolean(connection?.defaultCalendarId);
  return (
    <ModalBackdrop>
      <section ref={ref} role="dialog" aria-modal="true" aria-label="Quick add" className="event-dialog capture-dialog">
        <div className="event-dialog-heading">
          <h2>Add something</h2>
          <button aria-label="Close quick add" onClick={onClose} type="button"><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="capture-options">
          {options.map(({ kind, label, hint, icon: Icon }) => (
            <button
              aria-label={label}
              className={`capture-option capture-${kind}`}
              disabled={kind === "event" && !canAddEvents}
              key={kind}
              onClick={() => { onClose(); onSelect(kind); }}
              type="button"
            >
              <span className="capture-icon"><Icon size={24} aria-hidden="true" /></span>
              <span className="capture-label">{label}</span>
              <span className="capture-hint">{kind === "event" && !canAddEvents ? "Connect a calendar first" : hint}</span>
            </button>
          ))}
        </div>
      </section>
    </ModalBackdrop>
  );
}

export function QuickCapture({ onSelect }: { onSelect: (kind: CaptureKind) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="quick-add" aria-label="Quick add" aria-haspopup="dialog" onClick={() => setOpen(true)} type="button">
        <Plus size={26} strokeWidth={2.4} aria-hidden="true" />
        <span className="quick-add-label">New</span>
      </button>
      {open ? <CaptureMenu onSelect={onSelect} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
