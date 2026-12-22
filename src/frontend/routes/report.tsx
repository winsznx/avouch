import { useState, type ReactNode } from "react";
import type { PrintModel, PrintSection } from "../../core/print-model";
import type { OffDayType } from "../../core/types";
import type { ReportView } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { Chip } from "../components/chip";
import { ConfirmDialog } from "../components/confirm-dialog";
import { EmptyState } from "../components/empty-state";
import { InlineError } from "../components/error-state";
import { LoadState } from "../components/load-state";
import { Notice } from "../components/notice";
import { PracticeBanner } from "../components/practice-banner";
import { copy } from "../content/copy";
import { dateOnly, hours, slug, weekRange } from "../format";
import { downloadModelPdf } from "../pdf/download";
import { Link, useRouter } from "../router";
import { pickPlacement, useViewer } from "../viewer";
import { openRovo } from "./week";

const ABSENCE_KEYS: (OffDayType | "blank")[] = ["leave", "sick", "holiday", "school", "rest", "blank"];

export function ReportRoute({ placementId }: { placementId: string | null }): ReactNode {
  const { viewer } = useViewer();
  const { query } = useRouter();
  const resolved =
    placementId ??
    viewer.traineeOf.find((placement) => placement.id === query.get("placement"))?.id ??
    viewer.traineeOf[0]?.id ??
    pickPlacement(viewer, query.get("placement"))?.id ??
    null;
  const report = useCall("getReport", { placementId: resolved ?? "" }, { skip: resolved === null });
  return (
    <div className="page">
      <header className="page-header">
        <h1>{copy.report.title}</h1>
      </header>
      {resolved === null ? (
        <EmptyState message={copy.home.empty}>
          <Link to="/start" className="button">
            {copy.start.startPlacement}
          </Link>
        </EmptyState>
      ) : (
        <LoadState loaded={report} rows={8}>
          {(data) => <Report data={data} onData={report.setData} />}
        </LoadState>
      )}
    </div>
  );
}

function Report({ data, onData }: { data: ReportView; onData: (data: ReportView) => void }): ReactNode {
  const { placement, report } = data;
  const action = useAction();
  const [summary, setSummary] = useState(report.summary);
  const [skills, setSkills] = useState(report.skills);
  const [tools, setTools] = useState(report.tools);
  const [returnComment, setReturnComment] = useState("");
  const [confirmAttest, setConfirmAttest] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [rovoMissing, setRovoMissing] = useState(false);

  const isTrainee = data.viewerRole === "trainee";
  const isSupervisor = data.viewerRole === "supervisor";
  const editable = isTrainee && (report.status === "draft" || report.status === "returned");
  const dirty = summary !== report.summary || skills !== report.skills || tools !== report.tools;

  const save = async (): Promise<ReportView | null> => {
    const result = await action.run(() =>
      call("saveReport", { placementId: placement.id, summary, skills, tools }),
    );
    if (!result.ok) return null;
    onData(result.value);
    return result.value;
  };

  const submit = async (): Promise<void> => {
    if (dirty && (await save()) === null) return;
    const result = await action.run(() => call("submitReport", { placementId: placement.id }));
    if (result.ok) {
      setMessage(copy.report.submitted);
      onData(result.value);
    }
  };

  const attest = async (): Promise<void> => {
    const result = await action.run(() => call("attestReport", { placementId: placement.id }));
    if (result.ok) {
      setConfirmAttest(false);
      setMessage(copy.report.attested);
      onData(result.value);
    }
  };

  const giveBack = async (): Promise<void> => {
    if (returnComment.trim() === "") return action.setError(copy.review.needComment);
    const result = await action.run(() =>
      call("returnReport", { placementId: placement.id, comment: returnComment.trim() }),
    );
    if (result.ok) {
      setMessage(copy.report.returnedDone);
      onData(result.value);
    }
  };

  const exportPdf = async (): Promise<void> => {
    await action.run(() =>
      downloadModelPdf(reportModel(data), `avouch-${slug(placement.traineeName)}-placement-report.pdf`),
    );
  };

  const askRovo = async (): Promise<void> => {
    setRovoMissing(!(await openRovo(copy.report.rovoPrompt)));
  };

  return (
    <>
      <PracticeBanner show={placement.practice} />
      <div className="page-meta">
        <Chip tone={report.status === "attested" ? "success" : report.status === "returned" ? "danger" : "neutral"}>
          {copy.report.status[report.status]}
        </Chip>
        {report.attestedAt ? <span>{copy.report.attestedOn(dateOnly(report.attestedAt, placement.timeZone))}</span> : null}
      </div>
      <p className="counter">
        {data.signedWeeks === 0 ? copy.report.noSigned : copy.report.builtFrom(data.signedWeeks, data.unsignedWeeks)}
      </p>
      {report.status === "returned" && report.returnComment ? (
        <Notice tone="danger">{copy.report.returnedBy(report.returnComment)}</Notice>
      ) : null}
      {message ? <Notice tone="success">{message}</Notice> : null}

      <section className="card report-section">
        <h2>{copy.report.details}</h2>
        <dl className="detail-list">
          <div>
            <dt>{copy.report.trainee}</dt>
            <dd>{placement.traineeName}</dd>
          </div>
          <div>
            <dt>{copy.report.supervisor}</dt>
            <dd>{placement.supervisorName}</dd>
          </div>
          {placement.coordinatorName ? (
            <div>
              <dt>{copy.report.coordinator}</dt>
              <dd>{placement.coordinatorName}</dd>
            </div>
          ) : null}
          <div>
            <dt>{copy.report.dates}</dt>
            <dd>{weekRange(placement.startDate, placement.endDate)}</dd>
          </div>
          {placement.department ? (
            <div>
              <dt>{copy.report.department}</dt>
              <dd>{placement.department}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <section className="card report-section">
        <h2>{copy.report.summary}</h2>
        {editable ? (
          <>
            <label className="field">
              <span className="visually-hidden">{copy.report.summary}</span>
              <textarea value={summary} onChange={(event) => setSummary(event.target.value)} rows={6} />
              <small>{copy.report.summaryHelp}</small>
            </label>
            <button type="button" className="button button-subtle" onClick={() => void askRovo()}>
              {copy.report.askRovo}
            </button>
            {rovoMissing ? <p className="muted">{copy.editor.rovoMissing}</p> : null}
          </>
        ) : (
          <p className="prose">{report.summary || copy.report.none}</p>
        )}
      </section>

      <section className="card report-section">
        <h2>{copy.report.digest}</h2>
        {data.digest.length === 0 ? <p className="muted">{copy.report.noSigned}</p> : null}
        {data.digest.map((week) => (
          <div key={week.weekIndex} className="digest-week">
            <h3>{copy.report.weekDigest(week.weekIndex, weekRange(week.weekStart, week.weekEnd))}</h3>
            <ul>
              {week.lines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section className="card report-section">
        <h2>{copy.report.skills}</h2>
        {editable ? (
          <label className="field">
            <span className="visually-hidden">{copy.report.skills}</span>
            <textarea value={skills} onChange={(event) => setSkills(event.target.value)} rows={4} />
          </label>
        ) : (
          <p className="prose">{report.skills || copy.report.none}</p>
        )}
      </section>

      <section className="card report-section">
        <h2>{copy.report.tools}</h2>
        <dl className="detail-list">
          <div>
            <dt>{copy.report.projects}</dt>
            <dd>{data.projects.join(", ") || copy.report.none}</dd>
          </div>
          <div>
            <dt>{copy.report.spaces}</dt>
            <dd>{data.spaces.join(", ") || copy.report.none}</dd>
          </div>
        </dl>
        {editable ? (
          <label className="field">
            <span>{copy.report.tools}</span>
            <textarea value={tools} onChange={(event) => setTools(event.target.value)} rows={3} />
            <small>{copy.report.toolsHelp}</small>
          </label>
        ) : (
          <p className="prose">{report.tools || copy.report.none}</p>
        )}
      </section>

      <section className="card report-section">
        <h2>{copy.report.coverage}</h2>
        <ul className="coverage-list">
          {data.coverage.map((item) => (
            <li key={item.code}>
              <span className="grid-code">{item.code}</span> {item.title}{" "}
              <Chip tone={item.evidenced ? "success" : "neutral"}>
                {item.evidenced ? copy.report.evidenced : copy.report.untouched}
              </Chip>
              {item.retired ? <Chip tone="warning">{copy.objectives.retired}</Chip> : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="card report-section">
        <h2>{copy.report.hours}</h2>
        <dl className="detail-list">
          <div>
            <dt>{copy.report.hoursLogged}</dt>
            <dd>{hours(data.hoursSeconds)}</dd>
          </div>
          {ABSENCE_KEYS.map((key) => (
            <div key={key}>
              <dt>{copy.report.absence[key]}</dt>
              <dd>{data.absence[key]}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card report-section">
        <h2>{copy.report.visits}</h2>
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
      </section>

      <section className="card report-section">
        <h2>{copy.report.chainHead}</h2>
        <p className="mono-break">{report.fingerprint ?? data.chainHead ?? copy.report.noChain}</p>
      </section>

      {isSupervisor && report.status === "submitted" ? (
        <section className="card">
          <label className="field">
            <span>{copy.review.comment}</span>
            <textarea value={returnComment} onChange={(event) => setReturnComment(event.target.value)} rows={3} />
          </label>
        </section>
      ) : null}

      <InlineError message={confirmAttest ? null : action.error} />
      <div className="form-actions">
        <button type="button" className="button" onClick={() => void exportPdf()} disabled={action.busy}>
          {copy.report.pdf}
        </button>
        {editable ? (
          <>
            <button type="button" className="button" onClick={() => void save()} disabled={action.busy || !dirty}>
              {copy.report.save}
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => void submit()}
              disabled={action.busy || data.signedWeeks === 0}
            >
              {copy.report.submit}
            </button>
          </>
        ) : null}
        {isSupervisor && report.status === "submitted" ? (
          <>
            <button type="button" className="button" onClick={() => void giveBack()} disabled={action.busy}>
              {copy.report.returnReport}
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => setConfirmAttest(true)}
              disabled={action.busy}
            >
              {copy.report.attest}
            </button>
          </>
        ) : null}
      </div>

      {confirmAttest ? (
        <ConfirmDialog
          message={copy.report.attestConfirm(placement.traineeName)}
          confirmLabel={copy.report.attest}
          busy={action.busy}
          error={action.error}
          onConfirm={() => void attest()}
          onCancel={() => setConfirmAttest(false)}
        />
      ) : null}
    </>
  );
}

function textSection(label: string, text: string): PrintSection {
  return {
    label,
    columns: [label],
    rows: [{ cells: [{ text: text || copy.report.none, manual: false }], blank: text === "" }],
    totalHours: null,
  };
}

export function reportModel(data: ReportView): PrintModel {
  const { placement, report } = data;
  const header: PrintModel["header"] = [
    { label: copy.report.trainee, value: placement.traineeName },
    { label: copy.report.supervisor, value: placement.supervisorName },
    { label: copy.report.dates, value: weekRange(placement.startDate, placement.endDate) },
  ];
  if (placement.coordinatorName) header.push({ label: copy.report.coordinator, value: placement.coordinatorName });
  if (placement.department) header.push({ label: copy.report.department, value: placement.department });

  const sections: PrintSection[] = [
    textSection(copy.report.summary, report.summary),
    {
      label: copy.report.digest,
      columns: [copy.review.columns.week, copy.report.digest],
      rows: data.digest.map((week) => ({
        cells: [
          { text: copy.report.weekDigest(week.weekIndex, weekRange(week.weekStart, week.weekEnd)), manual: false },
          { text: week.lines.join("\n"), manual: false },
        ],
        blank: week.lines.length === 0,
      })),
      totalHours: null,
    },
    textSection(copy.report.skills, report.skills),
    textSection(
      copy.report.tools,
      [
        `${copy.report.projects}: ${data.projects.join(", ") || copy.report.none}`,
        `${copy.report.spaces}: ${data.spaces.join(", ") || copy.report.none}`,
        report.tools,
      ]
        .filter((line) => line !== "")
        .join("\n"),
    ),
    {
      label: copy.report.coverage,
      columns: [copy.objectives.code, copy.objectives.objTitle, copy.report.evidenced],
      rows: data.coverage.map((item) => ({
        cells: [
          { text: item.code, manual: false },
          { text: item.retired ? `${item.title} (${copy.objectives.retired})` : item.title, manual: false },
          { text: item.evidenced ? copy.report.evidenced : copy.report.untouched, manual: false },
        ],
        blank: false,
      })),
      totalHours: null,
    },
    {
      label: copy.report.hours,
      columns: [copy.report.hours, ""],
      rows: [
        { cells: [{ text: copy.report.hoursLogged, manual: false }, { text: hours(data.hoursSeconds), manual: false }], blank: false },
        ...ABSENCE_KEYS.map((key) => ({
          cells: [
            { text: copy.report.absence[key], manual: false },
            { text: String(data.absence[key]), manual: false },
          ],
          blank: false,
        })),
      ],
      totalHours: null,
    },
    {
      label: copy.report.visits,
      columns: [copy.cohort.visitDate, copy.cohort.visitComment, copy.cohort.visitAssessment],
      rows: data.visits.map((visit) => ({
        cells: [
          { text: visit.date, manual: false },
          { text: `${visit.comment}\n${visit.visitorName}`, manual: false },
          { text: visit.assessment, manual: false },
        ],
        blank: false,
      })),
      totalHours: null,
    },
    textSection(copy.report.chainHead, report.fingerprint ?? data.chainHead ?? copy.report.noChain),
  ];

  return {
    title: copy.report.pdfTitle,
    practice: placement.practice,
    header,
    sections,
    attestation: copy.report.builtFrom(data.signedWeeks, data.unsignedWeeks),
    blocks: [
      {
        kind: "signature",
        label: copy.report.attest,
        lines: report.attestedAt
          ? [report.attestedBy ?? placement.supervisorName, copy.report.attestedOn(dateOnly(report.attestedAt, placement.timeZone))]
          : [],
      },
    ],
    footer: "",
    seal: null,
  };
}
