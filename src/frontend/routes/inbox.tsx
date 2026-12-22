import { useState, type ReactNode } from "react";
import type { InboxRow, InboxView } from "../../shared/api";
import { useCall } from "../api";
import { Chip } from "../components/chip";
import { EmptyState } from "../components/empty-state";
import { LoadState } from "../components/load-state";
import { copy } from "../content/copy";
import { daysSince, hours, percent, weekRange } from "../format";
import { useRouter } from "../router";

type Tab = keyof InboxView;
const TABS: Tab[] = ["waiting", "returned", "signed", "closed"];

function oldestFirst(rows: InboxRow[]): InboxRow[] {
  return [...rows].sort((a, b) => (a.waitingSince ?? a.weekStart).localeCompare(b.waitingSince ?? b.weekStart));
}

export function InboxRoute(): ReactNode {
  const inbox = useCall("getInbox", {});
  const [tab, setTab] = useState<Tab>("waiting");
  return (
    <div className="page">
      <header className="page-header">
        <h1>{copy.review.inbox}</h1>
      </header>
      <div className="tabs" role="tablist" aria-label={copy.review.inbox}>
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            className={tab === name ? "tab tab-current" : "tab"}
            onClick={() => setTab(name)}
          >
            {copy.review.tabs[name]}
            {inbox.state === "ready" ? <span className="tab-count">{inbox.data[name].length}</span> : null}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        <LoadState loaded={inbox} rows={5}>
          {(data) => <InboxTable rows={oldestFirst(data[tab])} tab={tab} />}
        </LoadState>
      </div>
    </div>
  );
}

function InboxTable({ rows, tab }: { rows: InboxRow[]; tab: Tab }): ReactNode {
  const { navigate } = useRouter();
  if (rows.length === 0) {
    return <EmptyState message={tab === "waiting" ? copy.review.empty : copy.review.emptyOther} />;
  }
  return (
    <div className="table-wrap">
      <table className="table table-clickable">
        <thead>
          <tr>
            <th scope="col">{copy.review.columns.trainee}</th>
            <th scope="col">{copy.review.columns.week}</th>
            <th scope="col" className="num">
              {copy.review.columns.lines}
            </th>
            <th scope="col" className="num">
              {copy.review.columns.hours}
            </th>
            <th scope="col" className="num">
              {copy.review.columns.evidence}
            </th>
            <th scope="col">{copy.review.columns.waiting}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const open = (): void => navigate(`/review/${encodeURIComponent(row.weekId)}`);
            return (
              <tr key={row.weekId} onClick={open}>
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
                <td>{copy.review.weekCell(row.weekIndex, weekRange(row.weekStart, row.weekEnd))}</td>
                <td className="num">{row.lines}</td>
                <td className="num">{hours(row.hoursSeconds)}</td>
                <td className="num">{percent(row.evidenceShare)}</td>
                <td>{row.waitingSince ? copy.review.waitingFor(daysSince(row.waitingSince)) : copy.status[row.status]}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
