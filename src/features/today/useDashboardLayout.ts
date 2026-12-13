import { useEffect, useState } from "react";
import { boardSizeFor, layoutChangedEvent, layoutStorageKey, loadLayout, sameBoard } from "./dashboardLayout";
import type { BoardSize, DashboardLayout } from "./dashboardLayout";

const currentBoard = () => boardSizeFor(window.innerWidth, window.innerHeight);

/** The board size for this screen, updated when the window resizes or rotates. */
export function useBoardSize(): BoardSize {
  const [board, setBoard] = useState(currentBoard);
  useEffect(() => {
    const update = () => setBoard((previous) => {
      const next = currentBoard();
      return sameBoard(previous, next) ? previous : next;
    });
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return board;
}

/** The saved layout for a board size, kept in step with Settings and other tabs. */
export function useDashboardLayout(board: BoardSize): DashboardLayout {
  const [version, setVersion] = useState(0);
  const key = layoutStorageKey(board);
  useEffect(() => {
    const update = () => setVersion((value) => value + 1);
    const storage = (event: StorageEvent) => { if (event.key === key) update(); };
    window.addEventListener(layoutChangedEvent, update);
    window.addEventListener("storage", storage);
    return () => { window.removeEventListener(layoutChangedEvent, update); window.removeEventListener("storage", storage); };
  }, [key]);
  // `version` only forces a fresh read after a save.
  void version;
  return loadLayout(board);
}
