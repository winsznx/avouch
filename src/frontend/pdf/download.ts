import type { PrintModel } from "../../core/print-model";
import { layoutWeek } from "../../core/print";
import type { PrintableWeek } from "../../shared/api";
import { slug } from "../format";

export function downloadBytes(bytes: Uint8Array | string, filename: string, type: string): void {
  const part: BlobPart = typeof bytes === "string" ? bytes : new Uint8Array(bytes);
  const url = URL.createObjectURL(new Blob([part], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function weekFilename(p: PrintableWeek): string {
  const version = p.week.version > 1 ? `-v${p.week.version}` : "";
  return `avouch-${slug(p.placement.traineeName)}-week-${p.week.weekIndex}${version}.pdf`;
}

export async function downloadWeekPdf(p: PrintableWeek): Promise<void> {
  const { renderWeekPdf } = await import("../../pdf/render");
  const bytes = await renderWeekPdf(layoutWeek(p));
  downloadBytes(bytes, weekFilename(p), "application/pdf");
}

export async function downloadWeeksPdf(weeks: PrintableWeek[], filename: string): Promise<void> {
  const { renderWeeksPdf } = await import("../../pdf/render");
  const bytes = await renderWeeksPdf(weeks.map(layoutWeek));
  downloadBytes(bytes, filename, "application/pdf");
}

export async function downloadModelPdf(model: PrintModel, filename: string): Promise<void> {
  const { renderWeekPdf } = await import("../../pdf/render");
  const bytes = await renderWeekPdf(model);
  downloadBytes(bytes, filename, "application/pdf");
}
