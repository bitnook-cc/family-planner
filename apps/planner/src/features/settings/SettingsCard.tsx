import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

/**
 * One settings card: small icon, title, at most one line of description,
 * then the controls. Shared by every section on the Settings page.
 */
export function SettingsCard({
  icon,
  title,
  description,
  children,
  className,
  wide = false,
  label,
  titleId,
  tone = "settings",
}: {
  tone?: "accent" | "calendar" | "tasks" | "shopping" | "reminders" | "settings";
  icon: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  className?: string;
  wide?: boolean;
  label?: string;
  titleId?: string;
}) {
  return (
    <section
      aria-label={label}
      aria-labelledby={label ? undefined : titleId}
      data-tone={tone}
      className={`panel settings-section${wide ? " wide" : ""}${className ? ` ${className}` : ""}`}
    >
      <div className="settings-section-heading">
        <span aria-hidden="true">{icon}</span>
        <div>
          <h3 id={titleId}>{title}</h3>
          {description ? <p className="settings-description">{description}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

/**
 * Two-step destructive button: the first tap arms it, the second performs the
 * action. It disarms itself after a few seconds or when focus leaves it, so a
 * stray tap on the wall display can never remove anything on its own.
 */
export function ConfirmButton({
  children,
  confirmLabel,
  confirmHint,
  icon,
  onConfirm,
  disabled = false,
  className = "",
}: {
  children: ReactNode;
  confirmLabel: string;
  confirmHint?: ReactNode;
  icon?: ReactNode;
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const disarm = () => {
    window.clearTimeout(timer.current);
    setArmed(false);
  };

  return (
    <span className="confirm-action">
      <button
        className={`btn btn-danger${armed ? " confirming" : ""}${className ? ` ${className}` : ""}`}
        disabled={disabled}
        onBlur={disarm}
        onClick={() => {
          if (!armed) {
            setArmed(true);
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setArmed(false), 5000);
            return;
          }
          disarm();
          void onConfirm();
        }}
        type="button"
      >
        {icon}
        {armed ? confirmLabel : children}
      </button>
      {armed && confirmHint ? <span className="confirm-hint" role="status">{confirmHint}</span> : null}
    </span>
  );
}

/** Small inline status line under a card's controls. */
export function SettingsStatus({ message, error = false }: { message: string | null; error?: boolean }) {
  if (!message) return null;
  return error
    ? <p className="settings-error" role="alert">{message}</p>
    : <p className="settings-message" role="status">{message}</p>;
}
