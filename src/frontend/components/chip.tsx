import type { ReactNode } from "react";

export type ChipTone = "neutral" | "evidence" | "manual" | "reworded" | "success" | "warning" | "danger" | "info";

export function Chip({ tone = "neutral", children }: { tone?: ChipTone; children: ReactNode }): ReactNode {
  return <span className={`chip chip-${tone}`}>{children}</span>;
}
