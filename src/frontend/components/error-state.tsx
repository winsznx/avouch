import type { ReactNode } from "react";
import { copy } from "../content/copy";

export function ErrorState({ message, onRetry }: { message?: string; onRetry: () => void }): ReactNode {
  return (
    <div className="state state-error" role="alert">
      <p>{message ?? copy.common.error}</p>
      <button type="button" className="button" onClick={onRetry}>
        {copy.common.retry}
      </button>
    </div>
  );
}

export function InlineError({ message }: { message: string | null }): ReactNode {
  if (!message) return null;
  return (
    <p className="inline-error" role="alert">
      {message}
    </p>
  );
}
