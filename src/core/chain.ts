import { fingerprint, recordOfSignedWeek } from "./hash";
import type { Week } from "./types";
import type { VerifyVerdict } from "../shared/api";

export function signedInOrder(weeks: Week[]): Week[] {
  return weeks
    .filter((week) => week.signedAt !== null && week.fingerprint !== null)
    .sort((a, b) => (a.signedAt ?? "").localeCompare(b.signedAt ?? "") || a.id.localeCompare(b.id));
}

export function recomputedFingerprint(week: Week): string | null {
  const record = recordOfSignedWeek(week);
  return record ? fingerprint(record) : null;
}

export interface ChainCheck {
  intact: boolean;
  length: number;
  brokenAt: string | null;
}

export function checkChain(weeks: Week[], chainHead: string | null): ChainCheck {
  const signed = signedInOrder(weeks);
  let previous: string | null = null;
  for (const week of signed) {
    const actual = recomputedFingerprint(week);
    if (week.prevHash !== previous || actual !== week.fingerprint) {
      return { intact: false, length: signed.length, brokenAt: week.id };
    }
    previous = actual;
  }
  return { intact: previous === chainHead, length: signed.length, brokenAt: previous === chainHead ? null : "head" };
}

export function verdictFor(week: Week, allWeeks: Week[]): VerifyVerdict {
  const actual = recomputedFingerprint(week);
  if (!actual || actual !== week.fingerprint) return "mismatch";
  const newer = allWeeks.some(
    (other) =>
      other.weekIndex === week.weekIndex && other.version > week.version && other.fingerprint !== null,
  );
  return newer ? "superseded" : "match";
}

export function chainPosition(week: Week, allWeeks: Week[]): number {
  return signedInOrder(allWeeks).findIndex((other) => other.id === week.id) + 1;
}
