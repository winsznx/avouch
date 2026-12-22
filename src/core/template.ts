import type { Feed, Role } from "./types";

export type Binding =
  | "trainee.name"
  | "trainee.year"
  | "placement.department"
  | "week.range"
  | "week.start"
  | "week.end"
  | "week.number"
  | "day.name"
  | "day.date"
  | "line.text"
  | "line.hours"
  | "line.objective"
  | "line.evidence"
  | "line.kind"
  | "line.feed"
  | "week.summary"
  | "week.sketches"
  | "week.totalHours"
  | "signer.name"
  | "signer.date"
  | "trainee.submitDate"
  | "supervisor.comment"
  | "visit.comment"
  | "none";

export const BINDINGS: readonly Binding[] = [
  "trainee.name",
  "trainee.year",
  "placement.department",
  "week.range",
  "week.start",
  "week.end",
  "week.number",
  "day.name",
  "day.date",
  "line.text",
  "line.hours",
  "line.objective",
  "line.evidence",
  "line.kind",
  "line.feed",
  "week.summary",
  "week.sketches",
  "week.totalHours",
  "signer.name",
  "signer.date",
  "trainee.submitDate",
  "supervisor.comment",
  "visit.comment",
  "none",
];

export interface TemplateField {
  label: string;
  bind: Binding;
}

export interface TemplateSection {
  label: string;
  rowMode: "perDay" | "perWeek";
  feeds: Feed[];
  columns: TemplateField[];
}

export interface TemplateBlock {
  kind: "comment" | "signature";
  label: string;
  role: Role;
}

export interface Template {
  id: string;
  version: number;
  title: string;
  builtIn: boolean;
  objectiveLabel: string;
  voice: "sentences" | "keywords";
  header: TemplateField[];
  sections: TemplateSection[];
  attestation: string | null;
  blocks: TemplateBlock[];
  footer: string;
  notChecked: string[];
}

export function validateTemplate(template: Template): string | null {
  if (template.title.trim() === "") return "A form needs a title.";
  const hasLineSection = template.sections.some((section) =>
    section.columns.some((column) => column.bind === "line.text"),
  );
  if (!hasLineSection) return "A form needs one section for the week's work.";
  return null;
}
