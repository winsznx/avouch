import { useId, type ReactNode } from "react";
import { copy } from "../content/copy";

export function ConfirmDialog({
  message,
  confirmLabel,
  busy = false,
  error = null,
  tone = "primary",
  onConfirm,
  onCancel,
  children,
}: {
  message: string;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  tone?: "primary" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}): ReactNode {
  const titleId = useId();
  return (
    <div className="dialog-backdrop" onClick={busy ? undefined : onCancel}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !busy) onCancel();
        }}
      >
        <p id={titleId} className="dialog-message">
          {message}
        </p>
        {children}
        {error ? (
          <p className="inline-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={onCancel} disabled={busy}>
            {copy.common.cancel}
          </button>
          <button
            type="button"
            className={`button ${tone === "danger" ? "button-danger" : "button-primary"}`}
            onClick={onConfirm}
            disabled={busy}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
