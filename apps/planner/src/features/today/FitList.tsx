import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

/**
 * A list that never scrolls: rows that don't fully fit are hidden and counted,
 * so the widget can end with "+N more". Rows count as one item each; give a
 * heading `data-fit-count="0"` (it is never left alone at the bottom), or a row
 * holding several items `data-fit-count="3"`.
 *
 * When the list has no height limit (the phone stack), everything shows.
 */
export function FitList({
  children,
  className,
  more,
}: {
  children: ReactNode;
  className?: string;
  more: (hidden: number) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(0);

  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const rows = () => Array.from(list.children) as HTMLElement[];
    const measure = () => {
      const limit = list.clientHeight + 1;
      const overflowing = list.scrollHeight > limit;
      let count = 0;
      let lastShown: HTMLElement | null = null;
      for (const row of rows()) {
        const clipped = overflowing && row.offsetTop + row.offsetHeight > limit;
        row.toggleAttribute("data-clipped", clipped);
        if (clipped) count += Number(row.dataset.fitCount ?? 1);
        else lastShown = row;
      }
      // A day heading with nothing under it reads as "nothing that day".
      if (lastShown?.dataset.fitCount === "0" && lastShown !== list.firstElementChild) lastShown.toggleAttribute("data-clipped", true);
      setHidden(count);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    for (const row of rows()) observer.observe(row);
    return () => observer.disconnect();
  });

  return (
    <>
      <div className={`fit-list${className ? ` ${className}` : ""}`} ref={ref}>{children}</div>
      {hidden > 0 ? more(hidden) : null}
    </>
  );
}
