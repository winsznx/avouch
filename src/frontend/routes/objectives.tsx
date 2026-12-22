import { useState, type ReactNode } from "react";
import type { CoverageView } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { EmptyState } from "../components/empty-state";
import { InlineError } from "../components/error-state";
import { LoadState } from "../components/load-state";
import { Notice } from "../components/notice";
import { PracticeBanner } from "../components/practice-banner";
import { copy } from "../content/copy";
import { parseObjectiveList, type ObjectiveDraft } from "../parse";
import { Link, useRouter } from "../router";
import { allPlacements, pickPlacement, useViewer } from "../viewer";

export function ObjectivesRoute(): ReactNode {
  const { viewer } = useViewer();
  const { query, navigate } = useRouter();
  const placement = pickPlacement(viewer, query.get("placement"));
  const coverage = useCall("getCoverage", { placementId: placement?.id ?? "" }, { skip: placement === null });
  const placements = allPlacements(viewer);

  return (
    <div className="page page-wide">
      <header className="page-header">
        <h1>{coverage.state === "ready" ? coverage.data.objectiveLabel : copy.objectives.title}</h1>
        {placements.length > 1 && placement ? (
          <label className="field field-inline">
            <span>{copy.objectives.placement}</span>
            <select
              value={placement.id}
              onChange={(event) => navigate(`/objectives?placement=${encodeURIComponent(event.target.value)}`)}
            >
              {placements.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.traineeName}, {option.startDate}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </header>
      {placement === null ? (
        <EmptyState message={copy.objectives.noPlacement}>
          <Link to="/start" className="button">
            {copy.start.startPlacement}
          </Link>
        </EmptyState>
      ) : (
        <LoadState loaded={coverage} rows={8}>
          {(data) => <Coverage key={data.placement.id} data={data} onData={coverage.setData} />}
        </LoadState>
      )}
    </div>
  );
}

function Coverage({ data, onData }: { data: CoverageView; onData: (data: CoverageView) => void }): ReactNode {
  const cellState = new Map(data.cells.map((cell) => [`${cell.objectiveId}|${cell.weekIndex}`, cell.state]));
  const hasDrafts = data.cells.some((cell) => cell.state === "draft");
  return (
    <>
      <PracticeBanner show={data.placement.practice} />
      {data.objectives.length === 0 ? (
        <EmptyState message={copy.objectives.empty} />
      ) : (
        <section className="coverage">
          <p className="counter">{copy.objectives.totals(data.evidenced, data.total)}</p>
          <p className="muted">
            {copy.objectives.gridHelp} {hasDrafts ? copy.objectives.draftHelp : null}
          </p>
          <div className="table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th scope="col">{data.objectiveLabel}</th>
                  {data.weeks.map((week) => (
                    <th key={week.weekIndex} scope="col" className="grid-week" title={copy.objectives.weekFull(week.weekIndex)}>
                      {copy.objectives.week(week.weekIndex)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.objectives.map((objective) => (
                  <tr key={objective.id} className={objective.retired ? "grid-retired" : undefined}>
                    <th scope="row">
                      <span className="grid-code">{objective.code}</span> {objective.title}
                      {objective.retired ? <span className="grid-retired-label"> {copy.objectives.retired}</span> : null}
                    </th>
                    {data.weeks.map((week) => {
                      const state = cellState.get(`${objective.id}|${week.weekIndex}`);
                      const label =
                        state === "signed"
                          ? copy.objectives.cellSigned
                          : state === "draft"
                            ? copy.objectives.cellDraft
                            : copy.objectives.cellEmpty;
                      return (
                        <td key={week.weekIndex} className={`grid-cell grid-${state ?? "empty"}`}>
                          <span className="visually-hidden">{label}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {data.canEdit ? <ObjectiveEditor data={data} onData={onData} /> : null}
    </>
  );
}

function ObjectiveEditor({ data, onData }: { data: CoverageView; onData: (data: CoverageView) => void }): ReactNode {
  const action = useAction();
  const [rows, setRows] = useState<ObjectiveDraft[]>(
    data.objectives
      .filter((objective) => !objective.retired)
      .map((objective) => ({
        id: objective.id,
        code: objective.code,
        title: objective.title,
        description: objective.description,
      })),
  );
  const [paste, setPaste] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [saved, setSaved] = useState(false);

  const update = (index: number, patch: Partial<ObjectiveDraft>): void => {
    setSaved(false);
    setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const applyPaste = (): void => {
    const parsed = parseObjectiveList(paste);
    if (parsed.length === 0) {
      action.setError(copy.objectives.pasteNothing);
      return;
    }
    action.setError(null);
    setRows([...rows, ...parsed]);
    setPaste("");
    setPasteOpen(false);
  };

  const save = async (): Promise<void> => {
    const cleaned = rows.map((row) => ({ ...row, code: row.code.trim(), title: row.title.trim() }));
    if (cleaned.some((row) => row.code === "" || row.title === "")) {
      action.setError(copy.objectives.needCode);
      return;
    }
    const result = await action.run(() =>
      call("saveObjectives", { placementId: data.placement.id, objectives: cleaned }),
    );
    if (result.ok) {
      onData(result.value);
      setSaved(true);
    }
  };

  return (
    <section className="card form">
      <h2>{copy.objectives.editor}</h2>
      <div className="table-wrap">
        <table className="table table-edit">
          <thead>
            <tr>
              <th scope="col">{copy.objectives.code}</th>
              <th scope="col">{copy.objectives.objTitle}</th>
              <th scope="col">{copy.objectives.description}</th>
              <th scope="col">
                <span className="visually-hidden">{copy.common.remove}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id ?? `new-${index}`}>
                <td>
                  <input
                    aria-label={copy.objectives.code}
                    value={row.code}
                    onChange={(event) => update(index, { code: event.target.value })}
                    className="input-code-short"
                  />
                </td>
                <td>
                  <input
                    aria-label={copy.objectives.objTitle}
                    value={row.title}
                    onChange={(event) => update(index, { title: event.target.value })}
                  />
                </td>
                <td>
                  <input
                    aria-label={copy.objectives.description}
                    value={row.description}
                    onChange={(event) => update(index, { description: event.target.value })}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className="button button-subtle"
                    onClick={() => setRows(rows.filter((_, i) => i !== index))}
                  >
                    {copy.common.remove}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="form-actions form-actions-start">
        <button
          type="button"
          className="button"
          onClick={() => setRows([...rows, { id: null, code: "", title: "", description: "" }])}
        >
          {copy.objectives.addRow}
        </button>
        <button type="button" className="button" onClick={() => setPasteOpen(!pasteOpen)} aria-expanded={pasteOpen}>
          {copy.objectives.paste}
        </button>
      </div>
      {pasteOpen ? (
        <div className="inline-form">
          <label className="field">
            <span>{copy.objectives.paste}</span>
            <textarea value={paste} onChange={(event) => setPaste(event.target.value)} rows={6} />
            <small>{copy.objectives.pasteHelp}</small>
          </label>
          <button type="button" className="button" onClick={applyPaste}>
            {copy.objectives.pasteApply}
          </button>
        </div>
      ) : null}
      {saved ? <Notice tone="success">{copy.common.saved}</Notice> : null}
      <InlineError message={action.error} />
      <div className="form-actions">
        <button type="button" className="button button-primary" onClick={() => void save()} disabled={action.busy}>
          {action.busy ? copy.common.saving : copy.objectives.save}
        </button>
      </div>
    </section>
  );
}
