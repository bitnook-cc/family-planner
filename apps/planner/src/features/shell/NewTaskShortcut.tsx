import { useLocation, useNavigate } from "react-router-dom";
import { TaskEditor } from "../tasks/TaskEditor";

/**
 * Home-screen shortcut "New task" (/tasks?new=1): opens the task editor over the tasks page.
 * A `title` param (sent by the share target) prefills the task title.
 */
export function NewTaskShortcut() {
  const location = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(location.search);
  if (location.pathname !== "/tasks" || params.get("new") !== "1") return null;
  return <TaskEditor initialTitle={params.get("title")?.slice(0, 200) ?? undefined} onClose={() => navigate("/tasks", { replace: true })} />;
}
