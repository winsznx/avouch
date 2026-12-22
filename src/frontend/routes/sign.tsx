import { useMemo, useState, type ReactNode } from "react";
import { longDate, zonedTime } from "../../core/dates";
import { summaryText } from "../../core/metrics";
import { layoutWeek } from "../../core/print";
import type { Line } from "../../core/types";
import type { ReviewView } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { Chip } from "../components/chip";
import { ConfirmDialog } from "../components/confirm-dialog";
import { InlineError } from "../components/error-state";
import { EvidenceRefLabel } from "../components/evidence-ref";
import { LoadState } from "../components/load-state";
import { Notice } from "../components/notice";
import { PracticeBanner } from "../components/practice-banner";
import { PrintPreview } from "../components/print-preview";
import { copy } from "../content/copy";
import { dateTime, evidenceLabel, hours, longRange } from "../format";
import { downloadWeekPdf } from "../pdf/download";
import { Link } from "../router";
import { statusTone } from "./week";

export function SignRoute({ weekId }: { weekId: string }): ReactNode {
  const loaded = useCall("getReviewWeek", { weekId });
  return (
    <LoadState loaded={loaded} rows={10}>
      {(view) => <SignScreen view={view} onView={loaded.setData} />}
    </LoadState>
  );
}

function SignScreen({ view, onView }: { view: ReviewView; onView: (view: ReviewView) => void }): ReactNode {
  const { week, placement } = view;
  const [selectedId, setSelectedId] = useState<string | null>(week.lines[0]?.id ?? null);
  const [printed, setPrinted] = useState(week.status === "signed" || week.status === "locked");
  const [signedCode, setSignedCode] = useState<string | null>(null);
  const selected = week.lines.find((line) => line.id === selectedId) ?? null;

  const model = useMemo(
    () =>
      layoutWeek({
        week: view.week,
        days: view.days,
        placement: view.placement,
        template: view.template,
        objectives: view.objectives,
        visitComment: null,
        verifyUrl: null,
      }),
    [view],
  );

  const status = statusNote(view, signedCode);

  return (
    <div className="sign">
      <PracticeBanner show={placement.practice} />
      <header className="page-header">
        <p className="page-kicker">
          <Link to="/review">{copy.review.inbox}</Link>
        </p>
        <h1>
          {placement.traineeName}, {copy.editor.weekTitle(week.weekIndex, week.version)}
        </h1>
        <p className="page-sub">{longRange(week.weekStart, week.weekEnd)}</p>
        <div className="page-meta">
          <Chip tone={statusTone(week.status)}>{copy.status[week.status]}</Chip>
          <span>{copy.editor.templateLabel(view.template.title)}</span>
          <Link to={`/review/report/${encodeURIComponent(placement.id)}`}>{copy.review.report}</Link>
        </div>
      </header>

      <p className="summary-strip">{summaryText(view.summary)}</p>

      <div className="notices">
        {status ? <Notice tone={status.tone}>{status.text}</Notice> : view.notice ? <Notice>{view.notice}</Notice> : null}
        {week.reopenReason ? <Notice>{copy.editor.reopenNote(week.reopenReason)}</Notice> : null}
      </div>

      <div className="sign-grid">
        <section className="sign-week" aria-label={copy.review.theWeek}>
          <div className="segmented" role="group" aria-label={copy.review.theWeek}>
            <button type="button" aria-pressed={!printed} className="segment" onClick={() => setPrinted(false)}>
              {copy.review.asLines}
            </button>
            <button type="button" aria-pressed={printed} className="segment" onClick={() => setPrinted(true)}>
              {copy.review.asPrinted}
            </button>
          </div>
          {printed ? (
            <PrintPreview model={model} />
          ) : (
            <div className="paper paper-lines">
              {(week.signedDays ?? view.days).map((day) => {
                const lines = week.lines.filter((line) => line.date === day.date);
                return (
                  <section key={day.date} className="paper-day">
                    <h3>
                      {longDate(day.date)}
                      {day.type !== "worked" && day.type !== "blank" ? (
                        <span className="paper-day-type">{copy.dayType[day.type]}</span>
                      ) : null}
                    </h3>
                    {lines.length === 0 && day.type === "blank" ? (
                      <p className="blank-reason">{day.blankReason}</p>
                    ) : null}
                    <ul className="paper-lines-list">
                      {lines.map((line) => (
                        <li key={line.id}>
                          <button
                            type="button"
                            className={line.id === selectedId ? "paper-line paper-line-selected" : "paper-line"}
                            aria-pressed={line.id === selectedId}
                            onClick={() => setSelectedId(line.id)}
                          >
                            <span className="paper-line-text">{line.text}</span>
                            <span className="paper-line-meta">
                              {line.evidence[0] ? (
                                <span className="paper-line-ref">
                                  {evidenceLabel(line.evidence[0], placement.timeZone)}
                                  {line.evidence.length > 1 ? ` +${line.evidence.length - 1}` : ""}
                                </span>
                              ) : null}
                              {line.kind === "manual" ? <Chip tone="manual">{copy.kind.manual}</Chip> : null}
                              {line.kind === "reworded" ? <Chip tone="reworded">{copy.kind.reworded}</Chip> : null}
                              {line.hoursSeconds !== null ? (
                                <span>
                                  {copy.common.hoursUnit(hours(line.hoursSeconds))}
                                  {line.hoursManual ? ` ${copy.common.manual}` : ""}
                                </span>
                              ) : null}
                            </span>
                          </button>
                          {line.id === selectedId ? (
                            <div className="evidence-inline">
                              <LineEvidence line={line} view={view} />
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </section>

        <aside className="sign-side">
          <section className="card evidence-side" aria-live="polite">
            <h2>{copy.review.lineEvidence}</h2>
            {selected ? <LineEvidence line={selected} view={view} /> : <p className="muted">{copy.review.selectLine}</p>}
          </section>
          <SignActions view={view} onView={onView} signedCode={signedCode} onSigned={setSignedCode} />
        </aside>
      </div>
    </div>
  );
}

function statusNote(
  view: ReviewView,
  signedCode: string | null,
): { tone: "success" | "info" | "warning"; text: string } | null {
  const { week } = view;
  if (signedCode) return null;
  if (week.status === "draft") return { tone: "info", text: copy.editor.withdrawn };
  if ((week.status === "signed" || week.status === "locked") && week.signerName && week.signedAt) {
    return {
      tone: "success",
      text: copy.review.alreadySigned(week.signerName, zonedTime(week.signedAt, view.placement.timeZone)),
    };
  }
  return null;
}

function LineEvidence({ line, view }: { line: Line; view: ReviewView }): ReactNode {
  const { placement } = view;
  return (
    <div className="line-evidence-detail">
      <p className="line-text">{line.text}</p>
      {line.kind === "reworded" && line.originalText ? (
        <div className="original">
          <p className="field-label">{copy.review.original}</p>
          <p>{line.originalText}</p>
        </div>
      ) : null}
      {line.evidence.length === 0 ? (
        <p>
          <Chip tone="manual">{copy.kind.manual}</Chip> {copy.review.manualNothing}
        </p>
      ) : (
        <ul className="evidence-list">
          {line.evidence.map((ref) => (
            <li key={ref.id}>
              <EvidenceRefLabel
                evidence={ref}
                timeZone={placement.timeZone}
                practice={placement.practice}
                outOfReach={view.outOfReach.includes(ref.id)}
              />
              <span className="muted">
                {dateTime(ref.at, placement.timeZone)}. {copy.review.author(placement.traineeName)}.
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SignActions({
  view,
  onView,
  signedCode,
  onSigned,
}: {
  view: ReviewView;
  onView: (view: ReviewView) => void;
  signedCode: string | null;
  onSigned: (code: string) => void;
}): ReactNode {
  const { week, placement } = view;
  const action = useAction();
  const [comment, setComment] = useState(week.supervisorComment);
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const sign = async (): Promise<void> => {
    const result = await action.run(() => call("signWeek", { weekId: week.id, comment }));
    if (result.ok) {
      setConfirming(false);
      onSigned(result.value.code);
      onView(result.value);
    }
  };

  const giveBack = async (): Promise<void> => {
    if (comment.trim() === "") {
      action.setError(copy.review.needComment);
      return;
    }
    const result = await action.run(() => call("returnWeek", { weekId: week.id, comment: comment.trim() }));
    if (result.ok) {
      setDone(copy.review.returned);
      onView(result.value);
    }
  };

  const reopen = async (): Promise<void> => {
    if (reason.trim() === "") {
      action.setError(copy.review.needReason);
      return;
    }
    const result = await action.run(() => call("reopenWeek", { weekId: week.id, reason: reason.trim() }));
    if (result.ok) {
      setDone(copy.review.reopened);
      onView(result.value);
    }
  };

  const download = async (): Promise<void> => {
    await action.run(async () => downloadWeekPdf(await call("getPrintableWeek", { weekId: week.id })));
  };

  return (
    <section className="card sign-actions">
      {signedCode ? (
        <Notice tone="success">
          {copy.review.signed(week.weekIndex, signedCode)}{" "}
          <Link to={`/verify?code=${encodeURIComponent(signedCode)}`}>{copy.review.verifyLink}</Link>
        </Notice>
      ) : null}
      {done ? <Notice tone="success">{done}</Notice> : null}

      {view.canSign || view.canReturn ? (
        <label className="field">
          <span>{copy.review.comment}</span>
          <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={4} />
          <small>{copy.review.commentHelp}</small>
        </label>
      ) : null}

      {view.canReopen ? (
        <label className="field">
          <span>{copy.review.reopenReason}</span>
          <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} />
          <small>{copy.review.reopenHelp}</small>
        </label>
      ) : null}

      <InlineError message={confirming ? null : action.error} />

      <div className="form-actions form-actions-stack">
        {view.canReturn ? (
          <button type="button" className="button" onClick={() => void giveBack()} disabled={action.busy}>
            {copy.review.returnWeek}
          </button>
        ) : null}
        {view.canReopen ? (
          <button type="button" className="button" onClick={() => void reopen()} disabled={action.busy}>
            {copy.review.reopen}
          </button>
        ) : null}
        {week.status === "signed" || week.status === "locked" ? (
          <button type="button" className="button" onClick={() => void download()} disabled={action.busy}>
            {action.busy ? copy.common.preparingPdf : copy.common.downloadPdf}
          </button>
        ) : null}
        {view.canSign ? (
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              action.setError(null);
              setConfirming(true);
            }}
            disabled={action.busy}
          >
            {copy.review.sign}
          </button>
        ) : null}
      </div>

      {confirming ? (
        <ConfirmDialog
          message={copy.review.signConfirm(week.weekIndex, placement.traineeName)}
          confirmLabel={copy.review.sign}
          busy={action.busy}
          error={action.error}
          onConfirm={() => void sign()}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </section>
  );
}
