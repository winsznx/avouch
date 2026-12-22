import type { WebTriggerRequest, WebTriggerResponse } from "@forge/api";

import { escapeHtml } from "../core/storage-html";
import type { VerifyResult, VerifyVerdict } from "../shared/api";
import { verifyCode } from "../resolvers/verify";

export const VERDICT_TEXT: Record<VerifyVerdict, string> = {
  match: "This week is on record and unchanged since it was signed.",
  mismatch: "This record does not match its signature. Do not accept it.",
  unknown: "No signed week has this code.",
  superseded: "A newer signed version of this week exists.",
  rateLimited: "Too many checks. Try again in a minute.",
};

const VERDICT_COLOUR: Record<VerifyVerdict, string> = {
  match: "#216E4E",
  mismatch: "#AE2E24",
  unknown: "#44546F",
  superseded: "#A54800",
  rateLimited: "#44546F",
};

function row(label: string, value: string | null): string {
  if (!value) return "";
  return `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`;
}

export function renderVerifyPage(code: string, result: VerifyResult | null): string {
  const details = result
    ? [
        row("Trainee", result.traineeName),
        row("Week", result.weekIndex !== null ? `Week ${result.weekIndex}, ${result.weekStart ?? ""} to ${result.weekEnd ?? ""}` : null),
        row("Signed by", result.signerName ? `${result.signerName}, ${result.signerRole ?? ""}` : null),
        row("Signed at", result.signedAt ? `${result.signedAt.replace("T", " ").slice(0, 16)} UTC` : null),
        row("Version", result.version !== null ? String(result.version) : null),
        row("Fingerprint", result.fingerprint),
        row(
          "Chain",
          result.chainPosition !== null && result.chainLength !== null
            ? `week ${result.chainPosition} of ${result.chainLength}, ${result.chainIntact ? "chain intact" : "chain broken"}`
            : null,
        ),
      ].join("")
    : "";
  const verdict = result
    ? `<p class="verdict" style="border-color:${VERDICT_COLOUR[result.verdict]};color:${VERDICT_COLOUR[result.verdict]}">${escapeHtml(VERDICT_TEXT[result.verdict])}</p>`
    : "";
  const practice = result?.practice ? `<p class="practice">Practice data. Sample trainee, sample weeks.</p>` : "";
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Avouch verification</title>
<style>
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#172B4D;max-width:640px;margin:40px auto;padding:0 16px;line-height:1.5}
h1{font-size:24px;margin:0 0 4px}p.lead{color:#44546F;margin:0 0 24px}
form{display:flex;gap:8px;margin-bottom:24px}input{flex:1;font:inherit;padding:8px;border:1px solid #8590A2;border-radius:4px;text-transform:uppercase}
button{font:inherit;padding:8px 16px;border:0;border-radius:4px;background:#0C66E4;color:#fff;cursor:pointer}
.verdict{border-left:4px solid;padding:8px 12px;font-weight:600;background:#F7F8F9}
.practice{background:#FFF7D6;padding:8px 12px;border-radius:4px}
table{border-collapse:collapse;width:100%}th{text-align:left;color:#44546F;font-weight:500;padding:6px 12px 6px 0;vertical-align:top;width:120px}td{padding:6px 0;word-break:break-all}
</style></head><body>
<h1>Avouch verification</h1>
<p class="lead">Check that a signed logbook week is on record.</p>
<form method="get"><label for="code" hidden>Verification code</label><input id="code" name="code" placeholder="AV-XXXX-XXXX-XXXX" value="${escapeHtml(code)}" autocomplete="off"><button type="submit">Check</button></form>
${practice}${verdict}
${details ? `<table>${details}</table>` : ""}
</body></html>`;
}

export async function run(request: WebTriggerRequest): Promise<WebTriggerResponse> {
  const code = request.queryParameters.code?.[0] ?? "";
  const client = request.headers["x-forwarded-for"]?.[0]?.split(",")[0]?.trim() ?? "public";
  let result: VerifyResult | null = null;
  try {
    result = code ? await verifyCode(code, `ip:${client}`) : null;
  } catch (error) {
    console.error("Public verify failed", error);
  }
  const wantsJson = request.queryParameters.format?.[0] === "json";
  if (wantsJson) {
    return {
      statusCode: 200,
      headers: { "Content-Type": ["application/json"], "Cache-Control": ["no-store"] },
      body: JSON.stringify(result ?? { verdict: "unknown" }),
    };
  }
  return {
    statusCode: 200,
    headers: { "Content-Type": ["text/html; charset=utf-8"], "Cache-Control": ["no-store"] },
    body: renderVerifyPage(code, result),
  };
}
