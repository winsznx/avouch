import type { ReactNode } from "react";
import { copy } from "../content/copy";

export function Skeleton({ rows = 4, label }: { rows?: number; label?: string }): ReactNode {
  return (
    <div className="skeleton" role="status" aria-live="polite">
      <p className="skeleton-label">{label ?? copy.common.loading}</p>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row" style={{ width: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
}
