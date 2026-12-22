import type { ReactNode } from "react";
import type { Loaded } from "../api";
import { ErrorState } from "./error-state";
import { Skeleton } from "./skeleton";

export function LoadState<T>({
  loaded,
  rows,
  label,
  children,
}: {
  loaded: Loaded<T>;
  rows?: number;
  label?: string;
  children: (data: T) => ReactNode;
}): ReactNode {
  if (loaded.state === "loading") return <Skeleton rows={rows} label={label} />;
  if (loaded.state === "error") return <ErrorState message={loaded.error} onRetry={loaded.reload} />;
  return children(loaded.data);
}
