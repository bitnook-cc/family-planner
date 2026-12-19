/** The planner's address, when this deployment knows it. */
export function plannerUrl(path = "/") {
  const base = import.meta.env.VITE_PLANNER_URL?.trim();
  return base ? new URL(path, base).toString() : null;
}
