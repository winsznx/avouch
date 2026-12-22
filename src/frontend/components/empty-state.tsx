import type { ReactNode } from "react";

export function EmptyState({ message, children }: { message: string; children?: ReactNode }): ReactNode {
  return (
    <div className="state state-empty">
      <p>{message}</p>
      {children ? <div className="state-actions">{children}</div> : null}
    </div>
  );
}
