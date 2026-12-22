import type { ReactNode } from "react";

import { useCall } from "./api";
import { Chip } from "./components/chip";
import { LoadState } from "./components/load-state";
import { PracticeBanner } from "./components/practice-banner";
import { copy } from "./content/copy";
import { weekRange } from "./format";

export function IssuePanel({ issueKey }: { issueKey: string }): ReactNode {
  const panel = useCall("getIssuePanel", { issueKey });
  return (
    <div className="issue-panel">
      <LoadState loaded={panel} rows={2}>
        {(data) =>
          data === null ? (
            <p>{copy.panel.none}</p>
          ) : (
            <div>
              <PracticeBanner show={data.practice} />
              <p>
                <strong>{copy.panel.week(data.weekIndex, data.traineeName)}</strong> {weekRange(data.weekStart, data.weekEnd)}{" "}
                <Chip>{copy.status[data.status]}</Chip>
              </p>
              <p>{data.summaryText}</p>
              {data.code ? <p>{copy.panel.code(data.code)}</p> : null}
              <p>{copy.panel.open}</p>
            </div>
          )
        }
      </LoadState>
    </div>
  );
}
