import type { ReactNode } from "react";
import { createPortal } from "react-dom";
export function ModalBackdrop({ children, alert = false }: { children: ReactNode; alert?: boolean }) {
  return createPortal(<div className={`event-dialog-backdrop${alert ? " alert-overlay" : ""}`} role="presentation">{children}</div>, document.body);
}
