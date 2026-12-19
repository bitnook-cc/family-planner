/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_SUPABASE_URL?: string;
  /** Where the planner runs, for links back to it (shopping list, Today). */
  readonly VITE_PLANNER_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
