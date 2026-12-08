import { Check } from "lucide-react";
import { personStyle } from "./people";

export function CompletionCheck({
  completed,
  disabled = false,
  label,
  colour,
  onToggle,
}: {
  completed: boolean;
  disabled?: boolean;
  label: string;
  colour?: string;
  onToggle: () => void;
}) {
  return (
    <button
      aria-checked={completed}
      aria-label={`${completed ? "Mark incomplete" : "Complete"}: ${label}`}
      className={`check${completed ? " checked" : ""}`}
      disabled={disabled}
      onClick={onToggle}
      role="checkbox"
      style={personStyle(colour)}
      type="button"
    >
      {completed ? <Check size={17} strokeWidth={3} aria-hidden="true" /> : null}
    </button>
  );
}
