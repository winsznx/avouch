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
}: {
  evidence: EvidenceRef;
  timeZone: string;
  practice: boolean;
}): ReactNode {
  const label = evidenceLabel(evidence, timeZone);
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
