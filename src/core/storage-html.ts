import type { PrintModel } from "./print-model";

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function modelToStorageHtml(model: PrintModel): string {
  const parts: string[] = [];
  if (model.practice) parts.push("<p><strong>Practice data. Sample trainee, sample weeks.</strong></p>");
  parts.push("<table><tbody>");
  for (const field of model.header) {
    parts.push(`<tr><th>${escapeHtml(field.label)}</th><td>${escapeHtml(field.value)}</td></tr>`);
  }
  parts.push("</tbody></table>");
  for (const section of model.sections) {
    parts.push(`<h2>${escapeHtml(section.label)}</h2><table><tbody><tr>`);
    for (const column of section.columns) parts.push(`<th>${escapeHtml(column)}</th>`);
    parts.push("</tr>");
    for (const row of section.rows) {
      parts.push("<tr>");
      for (const cell of row.cells) {
        const text = escapeHtml(cell.text) + (cell.manual ? " <em>(manual)</em>" : "");
        parts.push(`<td>${text}</td>`);
      }
      parts.push("</tr>");
    }
    if (section.totalHours) parts.push(`<tr><td colspan="${section.columns.length}">Total: ${escapeHtml(section.totalHours)}</td></tr>`);
    parts.push("</tbody></table>");
  }
  if (model.attestation) parts.push(`<p>${escapeHtml(model.attestation)}</p>`);
  for (const block of model.blocks) {
    parts.push(`<h3>${escapeHtml(block.label)}</h3>`);
    for (const line of block.lines) parts.push(`<p>${escapeHtml(line)}</p>`);
  }
  if (model.seal) {
    parts.push(`<p>${escapeHtml(model.seal.signedLine)}</p>`);
    parts.push(`<p>Verification code: <strong>${escapeHtml(model.seal.code)}</strong></p>`);
    parts.push(`<p>Fingerprint: <code>${escapeHtml(model.seal.fingerprint)}</code></p>`);
    if (model.seal.verifyUrl) parts.push(`<p>Verify at ${escapeHtml(model.seal.verifyUrl)}</p>`);
  }
  if (model.footer) parts.push(`<p><em>${escapeHtml(model.footer)}</em></p>`);
  return parts.join("");
}
