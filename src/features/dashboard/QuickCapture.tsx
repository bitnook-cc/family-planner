import { ModalBackdrop } from "./ModalBackdrop";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { useGoogleCalendar } from "../calendar/GoogleCalendarContext";
import { useDialog } from "../../lib/useDialog";
function CaptureMenu({ onSelect, onClose }: { onSelect: (kind: string) => void; onClose: () => void }) {
  const ref = useDialog(onClose);
  const { connection } = useGoogleCalendar();
  return <ModalBackdrop><section ref={ref} role="dialog" aria-modal="true" aria-label="Quick add" className="event-dialog">
    <div className="event-dialog-heading"><h2>What would you like to add?</h2><button aria-label="Close quick add" onClick={onClose} type="button"><X /></button></div>
    <div className="capture-options">{[["task", "Task or routine"], ["shopping", "Shopping item"], ["reminder", "Reminder"], ["event", "Calendar event"]].map(([kind, label]) => <button className="secondary-button" key={kind} disabled={kind === "event" && !connection?.defaultCalendarId} onClick={() => { onClose(); onSelect(kind); }} type="button">{label}</button>)}</div>
    {!connection?.defaultCalendarId ? <p>Connect a calendar to add events.</p> : null}
  </section></ModalBackdrop>;
}
export function QuickCapture({ onSelect }: { onSelect: (kind: string) => void }) {
  const [open, setOpen] = useState(false);
  return <><button className="global-capture" aria-label="Quick add" aria-haspopup="dialog" onClick={() => setOpen(true)} type="button"><Plus size={20} aria-hidden="true" /><span>Quick add</span></button>{open ? <CaptureMenu onSelect={onSelect} onClose={() => setOpen(false)} /> : null}</>;
}
