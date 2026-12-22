import { fingerprint, toSignedRecord, verificationCode } from "./hash";
import type { Day, Line, Week } from "./types";

export interface Signature {
  signerAccountId: string;
  signerName: string;
  signedAt: string;
  comment: string;
  prevHash: string | null;
}

export function signWeek(week: Week, days: Day[], signature: Signature): Week {
  const signedAt = new Date(signature.signedAt).toISOString();
  const staged: Week = { ...week, supervisorComment: signature.comment };
  const record = toSignedRecord(staged, days, signature.signerAccountId, signedAt, signature.prevHash);
  const hash = fingerprint(record);
  return {
    ...staged,
    status: "signed",
    signedAt,
    signerAccountId: signature.signerAccountId,
    signerName: signature.signerName,
    signedDays: days.map((day) => ({ ...day })),
    prevHash: signature.prevHash,
    fingerprint: hash,
    code: verificationCode(hash),
    returnComment: null,
    returnedBy: null,
    updatedAt: signedAt,
  };
}

export function amendmentDraft(signed: Week, newId: string, now: string): Week {
  return {
    ...signed,
    id: newId,
    version: signed.version + 1,
    status: "draft",
    lines: signed.lines.map((line): Line => ({ ...line, evidence: [...line.evidence] })),
    supervisorComment: "",
    returnComment: null,
    returnedBy: null,
    submittedAt: null,
    signedAt: null,
    signerAccountId: null,
    signerName: null,
    fingerprint: null,
    prevHash: null,
    code: null,
    signedDays: null,
    supersededBy: null,
    reviewIssueKey: signed.reviewIssueKey,
    updatedAt: now,
  };
}

export function tamperOneCharacter(week: Week): Week {
  const [first, ...rest] = week.lines;
  if (!first) return { ...week, supervisorComment: `${week.supervisorComment}.` };
  const text = first.text.endsWith(".") ? `${first.text.slice(0, -1)},` : `${first.text}.`;
  return { ...week, lines: [{ ...first, text }, ...rest] };
}
