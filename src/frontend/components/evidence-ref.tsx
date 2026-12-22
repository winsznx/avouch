import type { ReactNode } from "react";
import type { EvidenceRef } from "../../core/types";
import { copy } from "../content/copy";
import { evidenceLabel } from "../format";
import { Chip } from "./chip";
import { ExternalLink } from "./external-link";

export function EvidenceRefLabel({
  evidence,
  timeZone,
  practice,
  outOfReach = false,
}: {
  evidence: EvidenceRef;
  timeZone: string;
  practice: boolean;
  outOfReach?: boolean;
}): ReactNode {
  const label = evidenceLabel(evidence, timeZone);
  if (outOfReach) {
    return (
      <span className="evidence-ref">
        {label} <span className="muted">{copy.review.outOfReach(evidence.source)}</span>
      </span>
    );
  }
  if (practice) {
    return (
      <span className="evidence-ref">
        <Chip tone="info">{copy.common.sample}</Chip> {label}
      </span>
    );
  }
  return (
    <span className="evidence-ref">
      <ExternalLink href={evidence.url}>{label}</ExternalLink>
    </span>
  );
}
