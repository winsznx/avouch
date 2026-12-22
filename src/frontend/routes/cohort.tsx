import { useState, type ReactNode } from "react";
import type { CohortRow } from "../../shared/api";
import { call, errorMessage, useAction, useCall } from "../api";
import { Chip } from "../components/chip";
import { EmptyState } from "../components/empty-state";
import { InlineError } from "../components/error-state";
import { LoadState } from "../components/load-state";
import { Notice } from "../components/notice";
import { copy } from "../content/copy";
import { dateOnly, hours, percent, slug } from "../format";
import { downloadBytes, downloadWeeksPdf } from "../pdf/download";
import { useRouter } from "../router";

type SortKey =
  | "traineeName"
  | "supervisorName"
  | "weeksSigned"
  | "late"
  | "missing"
  | "waiting"
  | "evidenceShare"
  | "eventsPerWorkingDay"
  | "hoursSeconds"
  | "objectivesEvidenced"
  | "lastSigned";

const COLUMNS: { key: SortKey; label: string; numeric: boolean }[] = [
  { key: "traineeName", label: copy.cohort.columns.trainee, numeric: false },
  { key: "supervisorName", label: copy.cohort.columns.supervisor, numeric: false },
  { key: "weeksSigned", label: copy.cohort.columns.signed, numeric: true },
  { key: "late", label: copy.cohort.columns.late, numeric: true },
  { key: "missing", label: copy.cohort.columns.missing, numeric: true },
  { key: "waiting", label: copy.cohort.columns.waiting, numeric: true },
  { key: "evidenceShare", label: copy.cohort.columns.density, numeric: true },
  { key: "eventsPerWorkingDay", label: copy.cohort.columns.perDay, numeric: true },
  { key: "hoursSeconds", label: copy.cohort.columns.hours, numeric: true },
  { key: "objectivesEvidenced", label: copy.cohort.columns.objectives, numeric: true },
  { key: "lastSigned", label: copy.cohort.columns.lastSigned, numeric: false },
];

function compare(a: CohortRow, b: CohortRow, key: SortKey): number {
  const left = a[key];
  const right = b[key];
  if (typeof left === "number" && typeof right === "number") return left - right;
  return String(left ?? "").localeCompare(String(right ?? ""));
}

export function CohortRoute(): ReactNode {
  const cohort = useCall("getCohort", {});
  return (
    <div className="page page-wide">
      <header className="page-header">
        <h1>{copy.cohort.title}</h1>
      </header>
      <LoadState loaded={cohort} rows={8}>
        {(rows) => (rows.length === 0 ? <EmptyState message={copy.cohort.empty} /> : <CohortTable rows={rows} />)}
      </LoadState>
    </div>
  );
}

type Progress = "waiting" | "working" | "done" | "failed" | "empty";

function CohortTable({ rows }: { rows: CohortRow[] }): ReactNode {
  const { navigate } = useRouter();
  const csv = useAction();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: "traineeName", descending: false });
  const [exported, setExported] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, { state: Progress; error: string | null }> | null>(null);
  const [pdfSummary, setPdfSummary] = useState<string | null>(null);

  const needle = filter.trim().toLowerCase();
  const visible = rows
    .filter(
      (row) =>
        needle === "" ||
        row.traineeName.toLowerCase().includes(needle) ||
        row.supervisorName.toLowerCase().includes(needle),
    )
    .sort((a, b) => (sort.descending ? -1 : 1) * compare(a, b, sort.key));

  const exportCsv = async (): Promise<void> => {
    setExported(null);
    const result = await csv.run(() => call("exportCsv", {}));
    if (result.ok) {
      downloadBytes(result.value.csv, "avouch-cohort.csv", "text/csv");
      const missing = result.value.missingTrainees;
      setExported(missing > 0 ? copy.cohort.exported(rows.length, missing) : copy.cohort.exportedNoMissing(rows.length));
    }
  };

  const exportPdfs = async (): Promise<void> => {
    const targets = visible;
    setPdfSummary(null);
    setProgress(Object.fromEntries(targets.map((row) => [row.placementId, { state: "waiting", error: null }])));
    const mark = (placementId: string, state: Progress, error: string | null = null): void =>
      setProgress((current) => ({ ...current, [placementId]: { state, error } }));
    let done = 0;
    let failed = 0;
    for (const row of targets) {
      mark(row.placementId, "working");
      try {
        const weeks = await call("getPrintableWeeks", { placementId: row.placementId, signedOnly: true });
        if (weeks.length === 0) {
          mark(row.placementId, "empty");
          continue;
        }
        await downloadWeeksPdf(weeks, `avouch-${slug(row.traineeName)}-signed-weeks.pdf`);
        mark(row.placementId, "done");
        done += 1;
      } catch (error) {
        mark(row.placementId, "failed", errorMessage(error));
        failed += 1;
      }
    }
    setPdfSummary(copy.cohort.pdfDone(done, failed));
  };

  const running = progress !== null && Object.values(progress).some((entry) => entry.state === "working");

  return (
    <>
      <div className="toolbar">
        <label className="field field-inline">
          <span className="visually-hidden">{copy.cohort.filter}</span>
          <input
            type="search"
            value={filter}
            placeholder={copy.cohort.filter}
            onChange={(event) => setFilter(event.target.value)}
          />
        </label>
        <div className="toolbar-actions">
          <button type="button" className="button" onClick={() => void exportCsv()} disabled={csv.busy}>
            {copy.cohort.exportCsv}
          </button>
          <button type="button" className="button" onClick={() => void exportPdfs()} disabled={running}>
            {copy.cohort.exportPdfs}
          </button>
        </div>
      </div>
      {exported ? <Notice tone="success">{exported}</Notice> : null}
      <InlineError message={csv.error} />

      <div className="table-wrap">
        <table className="table table-clickable">
          <thead>
            <tr>
              {COLUMNS.map((column) => {
                const active = sort.key === column.key;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    className={column.numeric ? "num" : undefined}
                    aria-sort={active ? (sort.descending ? "descending" : "ascending") : "none"}
                  >
                    <button
                      type="button"
                      className="sort-button"
                      onClick={() => setSort({ key: column.key, descending: active ? !sort.descending : column.numeric })}
                      aria-label={copy.cohort.sortBy(column.label)}
                    >
                      {column.label}
                      <span aria-hidden="true">{active ? (sort.descending ? " \u2193" : " \u2191") : ""}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const open = (): void => navigate(`/cohort/${encodeURIComponent(row.placementId)}`);
              return (
                <tr key={row.placementId} onClick={open}>
                  <td>
                    <button
                      type="button"
                      className="link-button"
                      onClick={(event) => {
                        event.stopPropagation();
                        open();
                      }}
                    >
                      {row.traineeName}
                    </button>{" "}
                    {row.practice ? <Chip tone="info">{copy.common.sample}</Chip> : null}
                  </td>
                  <td>{row.supervisorName}</td>
                  <td className="num">{row.weeksSigned}</td>
                  <td className="num">{row.late}</td>
                  <td className="num">{row.missing}</td>
                  <td className="num">{row.waiting}</td>
                  <td className="num">{percent(row.evidenceShare)}</td>
                  <td className="num">{row.eventsPerWorkingDay.toFixed(1)}</td>
                  <td className="num">{hours(row.hoursSeconds)}</td>
                  <td className="num">{copy.home.objectivesValue(row.objectivesEvidenced, row.objectivesTotal)}</td>
                  <td>{row.lastSigned ? dateOnly(row.lastSigned, "UTC") : copy.cohort.never}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {progress ? (
        <section className="card" aria-live="polite">
          <h2>{copy.cohort.progress}</h2>
          <ul className="progress-list">
            {rows
              .filter((row) => progress[row.placementId])
              .map((row) => {
                const entry = progress[row.placementId];
                if (!entry) return null;
                return (
                  <li key={row.placementId} className={`progress-${entry.state}`}>
                    <span>{row.traineeName}</span>
                    <span>{copy.cohort.progressState[entry.state]}</span>
                    {entry.error ? <span className="inline-error">{entry.error}</span> : null}
                  </li>
                );
              })}
          </ul>
          {pdfSummary ? <p>{pdfSummary}</p> : null}
        </section>
      ) : null}
    </>
  );
}
