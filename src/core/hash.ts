import { createHash } from "node:crypto";

import type { Day, SignedRecord, Week } from "./types";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Cannot hash a non-finite number.");
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value)
    .filter(([, inner]) => inner !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${canonicalJson(inner)}`).join(",")}}`;
}

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function toSignedRecord(
  week: Week,
  days: Day[],
  signerAccountId: string,
  signedAt: string,
  prevHash: string | null,
): SignedRecord {
  return {
    placementId: week.placementId,
    weekIndex: week.weekIndex,
    version: week.version,
    weekStart: week.weekStart,
    weekEnd: week.weekEnd,
    templateId: week.templateId,
    templateVersion: week.templateVersion,
    days: days.map((day) => ({ date: day.date, type: day.type, blankReason: day.blankReason })),
    lines: week.lines.map((line) => ({
      id: line.id,
      date: line.date,
      kind: line.kind,
      text: line.text,
      originalText: line.originalText,
      hoursSeconds: line.hoursSeconds,
      objectiveCodes: [...line.objectiveCodes],
      evidence: line.evidence.map((ref) => ({
        id: ref.id,
        source: ref.source,
        url: ref.url,
        at: new Date(ref.at).toISOString(),
        title: ref.title,
      })),
    })),
    supervisorComment: week.supervisorComment,
    signerAccountId,
    signedAt: new Date(signedAt).toISOString(),
    prevHash,
  };
}

export function fingerprint(record: SignedRecord): string {
  return sha256Hex(canonicalJson(record));
}

export function verificationCode(fingerprintHex: string): string {
  if (!/^[0-9a-f]{64}$/.test(fingerprintHex)) throw new Error("Not a SHA-256 fingerprint.");
  let bits = BigInt(`0x${fingerprintHex.slice(0, 15)}`);
  let chars = "";
  for (let i = 0; i < 12; i += 1) {
    chars = CROCKFORD[Number(bits & 31n)] + chars;
    bits >>= 5n;
  }
  return `AV-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function normaliseCode(input: string): string | null {
  const cleaned = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  const body = cleaned.startsWith("AV") ? cleaned.slice(2) : cleaned;
  if (body.length !== 12 || [...body].some((char) => !CROCKFORD.includes(char))) return null;
  return `AV-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

export function recordOfSignedWeek(week: Week): SignedRecord | null {
  if (!week.signerAccountId || !week.signedAt || !week.signedDays) return null;
  return toSignedRecord(week, week.signedDays, week.signerAccountId, week.signedAt, week.prevHash);
}
