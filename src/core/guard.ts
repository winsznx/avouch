import type { EvidenceEvent, Line } from "./types";

export const PROPOSAL_MAX_LENGTH = 280;

const TOKEN_PATTERNS: RegExp[] = [
  /https?:\/\/\S+/gi,
  /\b[A-Z][A-Z0-9]+-\d+\b/g,
  /\b\d{4}-\d{2}-\d{2}\b/g,
  /\b\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\b/g,
  /\d+(?:[.,]\d+)?/g,
];

const MONTH_WORDS =
  /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(t|tember)?|oct(ober)?|nov(ember)?|dec(ember)?|januar|februar|märz|mai|juni|juli|oktober|dezember)\b/gi;

export function tokensOf(text: string): string[] {
  const tokens = new Set<string>();
  let rest = text;
  for (const pattern of TOKEN_PATTERNS) {
    for (const match of rest.match(pattern) ?? []) tokens.add(match.replace(/[.,;:)]+$/, ""));
    rest = rest.replace(pattern, " ");
  }
  for (const match of text.match(MONTH_WORDS) ?? []) tokens.add(match.toLowerCase());
  return [...tokens].filter((token) => token !== "");
}

export function evidenceCorpus(line: Line | null, events: EvidenceEvent[]): string {
  const parts: string[] = [];
  if (line) {
    parts.push(line.text, line.originalText ?? "");
    for (const ref of line.evidence) parts.push(ref.title, ref.url);
  }
  for (const event of events) {
    parts.push(event.objectKey, event.objectTitle, event.container, event.url);
    parts.push(event.fromStatus ?? "", event.toStatus ?? "");
    if (event.version !== null) parts.push(String(event.version));
    if (event.seconds !== null) parts.push(String(event.seconds / 3600));
  }
  return parts.join(" \n ");
}

export type GuardResult = { ok: true } | { ok: false; reason: string };

export function guardProposal(text: string, line: Line | null, events: EvidenceEvent[]): GuardResult {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: false, reason: "The proposal is empty." };
  if (trimmed.length > PROPOSAL_MAX_LENGTH) {
    return { ok: false, reason: `The proposal is longer than ${PROPOSAL_MAX_LENGTH} characters.` };
  }
  if (!line && events.length === 0) {
    return { ok: false, reason: "Nothing is recorded for this day. Avouch can't write it for you." };
  }
  const corpus = evidenceCorpus(line, events);
  const corpusTokens = new Set([
    ...tokensOf(corpus).map((token) => token.toLowerCase()),
    ...(corpus.match(/\d+(?:[.,]\d+)?/g) ?? []),
  ]);
  for (const token of tokensOf(trimmed)) {
    if (corpusTokens.has(token.toLowerCase())) continue;
    return { ok: false, reason: `"${token}" isn't in this line's evidence.` };
  }
  return { ok: true };
}
