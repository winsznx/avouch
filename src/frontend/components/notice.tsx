import type { ReactNode } from "react";

export function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "success" | "warning" | "danger";
  children: ReactNode;
}): ReactNode {
  return (
    <div className={`notice notice-${tone}`} role={tone === "danger" ? "alert" : "status"} aria-live="polite">
      {children}
    </div>
  );
}
