import { useState, type ReactNode } from "react";
import { zonedDate } from "../../core/dates";
import type { TermView } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { InlineError } from "../components/error-state";
import { LoadState } from "../components/load-state";
import { Notice } from "../components/notice";
import { PracticeBanner } from "../components/practice-banner";
import { copy } from "../content/copy";
import { slug, weekRange } from "../format";
import { downloadWeeksPdf } from "../pdf/download";
import { Link, useRouter } from "../router";
import { TermStrip } from "./home";

export function TermRoute({ placementId }: { placementId: string }): ReactNode {
  const term = useCall("getTerm", { placementId });
  return (
    <div className="page">
      <header className="page-header">
        <p className="page-kicker">
          <Link to="/cohort">{copy.cohort.backToCohort}</Link>
        </p>
        <h1>{term.state === "ready" ? term.data.placement.traineeName : copy.cohort.term}</h1>
      </header>
      <LoadState loaded={term} rows={6}>
        {(data) => <Term data={data} onData={term.setData} />}
      </LoadState>
    </div>
  );
}

function Term({ data, onData }: { data: TermView; onData: (data: TermView) => void }): ReactNode {
  const { navigate } = useRouter();
  const { placement } = data;
  const pdf = useAction();

  const download = async (): Promise<void> => {
    await pdf.run(async () => {
      const weeks = await call("getPrintableWeeks", { placementId: placement.id, signedOnly: true });
      await downloadWeeksPdf(weeks, `avouch-${slug(placement.traineeName)}-signed-weeks.pdf`);
    });
  };

  return (
    <>
      <PracticeBanner show={placement.practice} />
      <p className="page-sub">
        {copy.cohort.readOnly} {placement.supervisorName}, {weekRange(placement.startDate, placement.endDate)}
      </p>
      <section className="term" aria-label={copy.cohort.term}>
        <h2>{copy.cohort.term}</h2>
        <TermStrip cells={data.strip} onOpen={(weekId) => navigate(`/review/${encodeURIComponent(weekId)}`)} />
      </section>
      <div className="form-actions form-actions-start">
        <Link to={`/review/report/${encodeURIComponent(placement.id)}`} className="button">
          {copy.cohort.openReport}
        </Link>
        <button type="button" className="button" onClick={() => void download()} disabled={pdf.busy}>
          {pdf.busy ? copy.common.preparingPdf : copy.cohort.downloadAll}
        </button>
      </div>
      <InlineError message={pdf.error} />

      <section className="card">
        <h2>{copy.cohort.visits}</h2>
        {data.visits.length === 0 ? <p className="muted">{copy.cohort.noVisits}</p> : null}
        <ul className="visit-list">
          {data.visits.map((visit) => (
            <li key={visit.id}>
              <p className="muted">{copy.cohort.visitBy(visit.visitorName, visit.date)}</p>
              <p>{visit.comment}</p>
              {visit.assessment ? <p className="visit-assessment">{visit.assessment}</p> : null}
            </li>
          ))}
        </ul>
        <VisitForm placementId={placement.id} timeZone={placement.timeZone} onData={onData} />
      </section>
    </>
  );
}

function VisitForm({
  placementId,
  timeZone,
  onData,
}: {
  placementId: string;
  timeZone: string;
  onData: (data: TermView) => void;
}): ReactNode {
  const action = useAction();
  const [date, setDate] = useState(() => zonedDate(Date.now(), timeZone));
  const [comment, setComment] = useState("");
  const [assessment, setAssessment] = useState("");
  const [added, setAdded] = useState(false);

  const save = async (): Promise<void> => {
    setAdded(false);
    if (date === "" || comment.trim() === "") return action.setError(copy.cohort.needVisit);
    const result = await action.run(() =>
      call("addVisit", { placementId, date, comment: comment.trim(), assessment: assessment.trim() }),
    );
    if (result.ok) {
      onData(result.value);
      setComment("");
      setAssessment("");
      setAdded(true);
    }
  };

  return (
    <form
      className="inline-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h3>{copy.cohort.addVisit}</h3>
      <p className="muted">{copy.cohort.visitHelp}</p>
      <label className="field field-narrow">
        <span>{copy.cohort.visitDate}</span>
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
      </label>
      <label className="field">
        <span>{copy.cohort.visitComment}</span>
        <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={3} />
      </label>
      <label className="field">
        <span>
          {copy.cohort.visitAssessment} <small>({copy.common.optional})</small>
        </span>
        <textarea value={assessment} onChange={(event) => setAssessment(event.target.value)} rows={2} />
      </label>
      {added ? <Notice tone="success">{copy.cohort.visitAdded}</Notice> : null}
      <InlineError message={action.error} />
      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={action.busy}>
          {copy.cohort.addVisit}
        </button>
      </div>
    </form>
  );
}
