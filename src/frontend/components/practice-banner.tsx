import type { ReactNode } from "react";
import { copy } from "../content/copy";

export function PracticeBanner({ show }: { show: boolean }): ReactNode {
  if (!show) return null;
  return <p className="practice-banner">{copy.common.practiceBanner}</p>;
}
