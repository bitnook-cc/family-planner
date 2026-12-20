import { Link, Navigate, Route, Routes } from "react-router-dom";
import { ArrowUpRight, ChefHat, LogOut, Settings } from "lucide-react";
import { RecipesProvider } from "./RecipesProvider";
import { SessionProvider } from "./SessionProvider";
import { useSession } from "./sessionContext";
import { plannerUrl } from "./plannerLinks";
import { RecipeList } from "./pages/RecipeList";
import { RecipeDetail } from "./pages/RecipeDetail";
import { RecipeEditor } from "./pages/RecipeEditor";
import { SettingsPage } from "./pages/SettingsPage";
import { RecipeSetsPage } from "./pages/RecipeSetsPage";
import type { RecipeStore } from "./data/types";

export function App({ store }: { store?: RecipeStore }) {
  return (
    <SessionProvider store={store}>
      <Shell />
    </SessionProvider>
  );
}

function Shell() {
  const { state, signIn, signOut } = useSession();
  const planner = plannerUrl();
  return (
    <div className="recipes-app">
      <header className="recipes-bar">
        <a className="recipes-brand" href="/">
          <span className="recipes-mark" aria-hidden="true"><ChefHat size={20} /></span>
          Recipes
        </a>
        <nav className="recipes-bar-links" aria-label="Homebase">
          {state.status === "ready" ? <Link aria-label="Settings" className="icon-btn" title="Settings" to="/settings"><Settings size={18} aria-hidden="true" /></Link> : null}
          {planner ? <a className="btn btn-ghost" href={planner}>Planner<ArrowUpRight size={16} aria-hidden="true" /></a> : null}
          {state.status === "ready" && state.store.kind === "household" ? (
            <button aria-label="Sign out" className="icon-btn" onClick={() => void signOut()} title="Sign out" type="button"><LogOut size={18} aria-hidden="true" /></button>
          ) : null}
        </nav>
      </header>
      <main className="recipes-main">
        {state.status === "loading" ? <p className="recipes-status" role="status">Loading…</p> : null}
        {state.status === "error" ? <p className="recipes-status auth-error" role="alert">{state.message}</p> : null}
        {state.status === "signedOut" ? (
          <section className="card recipes-sign-in">
            <h1>Your family's recipes</h1>
            <p className="muted">Sign in with the Google account you use for the Homebase planner. Recipes are shared with your household, and ingredients go straight onto its shopping list.</p>
            <button className="btn btn-lg" onClick={() => void signIn()} type="button">Sign in with Google</button>
          </section>
        ) : null}
        {state.status === "ready" ? (
          <RecipesProvider store={state.store}>
            {state.store.kind === "demo" ? <p className="recipes-demo-note">Demo: recipes are kept in this browser only.</p> : null}
            <Routes>
              <Route element={<RecipeList />} path="/" />
              <Route element={<RecipeEditor />} path="/recipes/new" />
              <Route element={<RecipeDetail />} path="/recipes/:id" />
              <Route element={<RecipeEditor />} path="/recipes/:id/edit" />
              <Route element={<SettingsPage />} path="/settings" />
              <Route element={<RecipeSetsPage />} path="/sets" />
              <Route element={<RecipeSetsPage />} path="/sets/:setId" />
              <Route element={<Navigate replace to="/" />} path="*" />
            </Routes>
          </RecipesProvider>
        ) : null}
      </main>
    </div>
  );
}
