import type { ReactNode } from "react";
import { StatusCluster } from "../features/shell/StatusCluster";

/**
 * One compact row per page: title on the left, page actions and the household
 * clock/weather on the right. Replaces the old full-height greeting header.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  large = false,
  titleId,
  hideWeather = false,
  hideClock = false,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  large?: boolean;
  titleId?: string;
  /** Set by the Today board when it shows the weather or clock as widgets. */
  hideWeather?: boolean;
  hideClock?: boolean;
}) {
  return (
    <header className={`page-header${large ? " large" : ""}`}>
      <div className="page-title">
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
        <h1 id={titleId}>{title}</h1>
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
      <StatusCluster hideClock={hideClock} hideWeather={hideWeather} large={large} />
    </header>
  );
}
