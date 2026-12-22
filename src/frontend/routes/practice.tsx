import { useState, type ReactNode } from "react";
import { call, useAction } from "../api";
import { ConfirmDialog } from "../components/confirm-dialog";
import { InlineError } from "../components/error-state";
import { Notice } from "../components/notice";
import { copy } from "../content/copy";
import { useRouter } from "../router";
import { useViewer } from "../viewer";

export function PracticeRoute(): ReactNode {
  const { viewer, reloadViewer } = useViewer();
  const { navigate } = useRouter();
  const load = useAction();
  const own = useAction();
  const remove = useAction();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removed, setRemoved] = useState<string | null>(null);
  const loadLabel = viewer.practicePlacementId ? copy.practice.open : copy.practice.load;

  const loadPractice = async (): Promise<void> => {
    const result = await load.run(() => call("loadPractice", {}));
    if (result.ok) {
      reloadViewer();
      navigate(`/review/${encodeURIComponent(result.value.weekId)}`);
    }
  };

  const buildOwn = async (): Promise<void> => {
    const result = await own.run(() => call("buildOwnWeek", {}));
    if (result.ok) {
      reloadViewer();
      navigate(`/me/week/${encodeURIComponent(result.value.weekId)}`);
    }
  };

  const removePractice = async (): Promise<void> => {
    const result = await remove.run(() => call("removePractice", { deleteIssues: true }));
    if (result.ok) {
      setConfirmRemove(false);
      setRemoved(copy.practice.removed(result.value.removedRows, result.value.removedIssues));
      reloadViewer();
    }
  };

  return (
    <div className="page">
      <header className="page-header">
        <h1>{copy.practice.title}</h1>
        <p className="page-sub">{copy.practice.lede}</p>
      </header>
      {removed ? <Notice tone="success">{removed}</Notice> : null}

      <section className="card action-card">
        <div>
          <h2>{loadLabel}</h2>
          <p>{copy.practice.loadHelp}</p>
        </div>
        <div className="action-card-actions">
          <button
            type="button"
            className="button button-primary"
            onClick={() => void loadPractice()}
            disabled={load.busy}
          >
            {load.busy ? copy.practice.loading : loadLabel}
          </button>
          <InlineError message={load.error} />
        </div>
      </section>

      <section className="card action-card">
        <div>
          <h2>{copy.practice.buildOwn}</h2>
          <p>{copy.practice.buildOwnHelp}</p>
        </div>
        <div className="action-card-actions">
          <button type="button" className="button" onClick={() => void buildOwn()} disabled={own.busy}>
            {own.busy ? copy.practice.building : copy.practice.buildOwn}
          </button>
          <InlineError message={own.error} />
        </div>
      </section>

      <section className="card action-card">
        <div>
          <h2>{copy.practice.remove}</h2>
          <p>{copy.practice.removeHelp}</p>
        </div>
        <div className="action-card-actions">
          <button
            type="button"
            className="button button-danger-subtle"
            onClick={() => setConfirmRemove(true)}
            disabled={remove.busy}
          >
            {copy.practice.remove}
          </button>
          {removed === null ? <InlineError message={confirmRemove ? null : remove.error} /> : null}
        </div>
      </section>

      {confirmRemove ? (
        <ConfirmDialog
          message={copy.practice.removeConfirm}
          confirmLabel={copy.practice.remove}
          tone="danger"
          busy={remove.busy}
          error={remove.error}
          onConfirm={() => void removePractice()}
          onCancel={() => setConfirmRemove(false)}
        />
      ) : null}
    </div>
  );
}
