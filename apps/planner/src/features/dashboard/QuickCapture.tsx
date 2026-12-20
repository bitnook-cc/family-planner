import { ModalBackdrop, useDialog } from "@homebase/ui";
import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { CalendarPlus, CircleCheckBig, Plus, ShoppingBasket, X } from "lucide-react";
import { useGoogleCalendar } from "../calendar/GoogleCalendarContext";
import { useAuth } from "../auth/AuthContext";

export type CaptureKind = "event" | "task" | "shopping";

const options: Array<{ kind: CaptureKind; label: string; hint: string; icon: LucideIcon }> = [
  { kind: "event", label: "Calendar event", hint: "Saved to Google Calendar", icon: CalendarPlus },
  { kind: "task", label: "Task or routine", hint: "One-off, repeating, a checklist or an alert", icon: CircleCheckBig },
  { kind: "shopping", label: "Shopping item", hint: "Add to the shared list", icon: ShoppingBasket },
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

/** The Add button: floating (tablets), at the top of the rail (landscape) or in the middle of the phone tab bar. */
export function QuickCapture({ onSelect, inTabBar = false }: { onSelect: (kind: CaptureKind) => void; inTabBar?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={inTabBar ? "quick-add nav-capture" : "quick-add"} aria-label="Quick add" aria-haspopup="dialog" onClick={() => setOpen(true)} type="button">
        <Plus size={26} strokeWidth={2.4} aria-hidden="true" />
        <span className="quick-add-label">New</span>
      </button>
      {open ? <CaptureMenu onSelect={onSelect} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
