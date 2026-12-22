import { useState, type ReactNode } from "react";
import { shortDate, weekdayName, zonedDate, zonedTime } from "../../core/dates";
import type { EvidenceSource } from "../../core/types";
import type { EvidenceView } from "../../shared/api";
import { call, useAction, useCall } from "../api";
import { Chip } from "../components/chip";
import { EmptyState } from "../components/empty-state";
import { InlineError } from "../components/error-state";
import { ExternalLink } from "../components/external-link";
import { LoadState } from "../components/load-state";
import { Notice } from "../components/notice";
import { copy } from "../content/copy";
import { Link } from "../router";

export function EvidenceRoute({ weekId }: { weekId: string }): ReactNode {
  const evidence = useCall("getEvidence", { weekId });
  const week = useCall("getWeek", { weekId });
  return (
    <div className="page page-wide">
      <header className="page-header">
        <p className="page-kicker">
          <Link to={`/me/week/${encodeURIComponent(weekId)}`}>{copy.evidence.backToWeek}</Link>
        </p>
        <h1>{copy.evidence.title}</h1>
        <p className="page-sub">{copy.evidence.lede}</p>
        <p>
          <Link to="/me/privacy">{copy.evidence.privacy}</Link>
        </p>
      </header>
      <LoadState loaded={evidence} rows={8} label={copy.editor.loading}>
        {(data) => (
          <EvidenceTable
            data={data}
            timeZone={week.state === "ready" ? week.data.placement.timeZone : "UTC"}
            practice={week.state === "ready" ? week.data.placement.practice : false}
            onData={evidence.setData}
          />
        )}
      </LoadState>
    </div>
  );
}

function EvidenceTable({
  data,
  timeZone,
  practice,
  onData,
}: {
  data: EvidenceView;
  timeZone: string;
  practice: boolean;
  onData: (data: EvidenceView) => void;
}): ReactNode {
  const action = useAction();
  const [day, setDay] = useState("");
  const [source, setSource] = useState("");
  const [project, setProject] = useState("");

  const rows = [...data.rows].sort((a, b) => a.event.at.localeCompare(b.event.at));
  const days = [...new Set(rows.map((row) => zonedDate(row.event.at, timeZone)))];
  const sources = [...new Set(rows.map((row) => row.event.source))];
  const projects = [...new Set(rows.map((row) => row.event.container))].sort();
  const visible = rows.filter(
    (row) =>
      (day === "" || zonedDate(row.event.at, timeZone) === day) &&
      (source === "" || row.event.source === source) &&
      (project === "" || row.event.container === project),
  );

  const toggle = (eventId: string, included: boolean): void => {
    void action
      .run(() => call("setEventIncluded", { weekId: data.weekId, eventId, included }))
      .then((result) => {
        if (result.ok) onData(result.value);
      });
  };

  const sourceName = (value: EvidenceSource): string => copy.evidence.source[value];

  return (
    <>
      <p className="counter" aria-live="polite">
        {copy.evidence.counter(data.found, data.excluded, data.inWeek)}
      </p>
      {data.sourceErrors.includes("confluence") ? <Notice tone="warning">{copy.editor.sourceDown}</Notice> : null}
      {data.sourceErrors.includes("jira") ? <Notice tone="warning">{copy.editor.jiraDown}</Notice> : null}
      <InlineError message={action.error} />
      {rows.length === 0 ? (
        <EmptyState message={copy.evidence.empty} />
      ) : (
        <>
          <div className="filters">
            <label className="field field-inline">
              <span>{copy.evidence.filters.day}</span>
              <select value={day} onChange={(event) => setDay(event.target.value)}>
                <option value="">{copy.evidence.filters.all}</option>
                {days.map((date) => (
                  <option key={date} value={date}>
                    {weekdayName(date)} {shortDate(date)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field-inline">
              <span>{copy.evidence.filters.source}</span>
              <select value={source} onChange={(event) => setSource(event.target.value)}>
                <option value="">{copy.evidence.filters.all}</option>
                {sources.map((value) => (
                  <option key={value} value={value}>
                    {sourceName(value)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field-inline">
              <span>{copy.evidence.filters.project}</span>
              <select value={project} onChange={(event) => setProject(event.target.value)}>
                <option value="">{copy.evidence.filters.all}</option>
                {projects.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {visible.length === 0 ? (
            <EmptyState message={copy.evidence.noMatches} />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">{copy.evidence.columns.time}</th>
                    <th scope="col">{copy.evidence.columns.source}</th>
                    <th scope="col">{copy.evidence.columns.type}</th>
                    <th scope="col">{copy.evidence.columns.title}</th>
                    <th scope="col">{copy.evidence.columns.link}</th>
                    <th scope="col">{copy.evidence.columns.included}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const { event } = row;
                    const date = zonedDate(event.at, timeZone);
                    const standing = row.excludedBy !== null && row.excludedBy !== "event";
                    return (
                      <tr key={event.id} className={row.included ? undefined : "row-excluded"}>
                        <td className="nowrap">
                          {weekdayName(date).slice(0, 3)} {shortDate(date)}, {zonedTime(event.at, timeZone)}
                        </td>
                        <td>{sourceName(event.source)}</td>
                        <td>{copy.evidence.kinds[event.kind]}</td>
                        <td>
                          {event.objectKey} {event.objectTitle}
                        </td>
                        <td>
                          {practice ? (
                            <Chip tone="info">{copy.common.sample}</Chip>
                          ) : (
                            <ExternalLink href={event.url}>{event.objectKey}</ExternalLink>
                          )}
                        </td>
                        <td>
                          {standing && row.excludedBy ? (
                            <Chip tone="warning">{copy.evidence.excludedBy[row.excludedBy]}</Chip>
                          ) : (
                            <label className="toggle">
                              <input
                                type="checkbox"
                                checked={row.included}
                                disabled={action.busy}
                                onChange={() => toggle(event.id, !row.included)}
                              />
                              <span>{row.included ? copy.evidence.included : copy.evidence.excluded}</span>
                            </label>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
