import type { Binding, TemplateBlock, TemplateField, TemplateSection } from "./template";
import type { PrintBlock, PrintCell, PrintModel, PrintRow, PrintSection } from "./print-model";
import type { Day, DayType, Feed, Line, LineKind } from "./types";
import type { PrintableWeek } from "../shared/api";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SUMMARY_LIMIT = 600;

const DAY_LABELS: Record<Exclude<DayType, "worked" | "blank">, string> = {
  leave: "Leave",
  sick: "Sick",
  holiday: "Public holiday",
  school: "School day",
  rest: "Rest day",
};

const KIND_LABELS: Record<LineKind, string> = {
  evidence: "Evidence",
  manual: "Manual",
  reworded: "Reworded",
};

const FEED_LABELS: Record<Feed, string> = {
  work: "Work",
  instruction: "Instruction",
  school: "School",
  offJob: "Off-the-job",
};

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function parseDate(value: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function formatDate(value: string): string {
  const parts = parseDate(value);
  if (!parts) return value;
  return `${parts.day} ${MONTHS[parts.month - 1] ?? ""} ${parts.year}`;
}

export function formatDateTimeUtc(value: string): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;
  const hours = String(at.getUTCHours()).padStart(2, "0");
  const minutes = String(at.getUTCMinutes()).padStart(2, "0");
  return `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()] ?? ""} ${at.getUTCFullYear()} ${hours}:${minutes} UTC`;
}

export function weekdayName(value: string): string {
  const parts = parseDate(value);
  if (!parts) return "";
  const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  return WEEKDAYS[weekday] ?? "";
}

export function formatHours(seconds: number): string {
  const hours = Math.round((seconds / 3600) * 100) / 100;
  return String(hours);
}

function signedVerifyUrl(base: string | null, code: string): string | null {
  if (base === null) return null;
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}code=${encodeURIComponent(code)}`;
}

function dayLabel(day: Day): string {
  if (day.type === "blank") return day.blankReason ?? "";
  if (day.type === "worked") return "";
  return DAY_LABELS[day.type];
}

function compareByDate(a: Line, b: Line): number {
  if (a.date < b.date) return -1;
  if (a.date > b.date) return 1;
  return 0;
}

function summarise(lines: Line[]): string {
  const seen = new Set<string>();
  const texts: string[] = [];
  for (const line of [...lines].sort(compareByDate)) {
    const text = line.text.trim();
    if (text === "" || seen.has(text)) continue;
    seen.add(text);
    texts.push(text);
  }
  const joined = texts.join("; ");
  if (joined.length <= SUMMARY_LIMIT) return joined;
  const cut = joined.slice(0, SUMMARY_LIMIT);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}...`;
}

function usesLines(section: TemplateSection): boolean {
  return section.columns.some((column) => column.bind.startsWith("line.") || column.bind.startsWith("day."));
}

interface RowContext {
  date: string | null;
  line: Line | null;
  showDay: boolean;
}

class WeekLayout {
  private readonly retiredCodes: Set<string>;

  constructor(private readonly p: PrintableWeek) {
    this.retiredCodes = new Set(p.objectives.filter((objective) => objective.retired).map((o) => o.code));
  }

  build(): PrintModel {
    const { week, template } = this.p;
    return {
      title: `${template.title} · Week ${week.weekIndex}`,
      practice: week.practice,
      header: [
        ...template.header.map((field) => ({ label: field.label, value: this.weekValue(field.bind) })),
        ...(week.reopenReason ? [{ label: "Signed late", value: week.reopenReason }] : []),
      ],
      sections: template.sections.map((section) => this.section(section)),
      attestation: template.attestation,
      blocks: template.blocks.map((block) => this.block(block)),
      footer: template.footer,
      seal: this.seal(),
    };
  }

  private weekValue(bind: Binding): string {
    const { week, placement } = this.p;
    switch (bind) {
      case "trainee.name":
        return placement.traineeName;
      case "trainee.year":
        return placement.trainingYear;
      case "placement.department":
        return placement.department;
      case "week.range":
        return `${formatDate(week.weekStart)} to ${formatDate(week.weekEnd)}`;
      case "week.start":
        return formatDate(week.weekStart);
      case "week.end":
        return formatDate(week.weekEnd);
      case "week.number":
        return String(week.weekIndex);
      case "week.summary":
        return summarise(week.lines);
      case "week.sketches":
        return "";
      case "week.totalHours":
        return formatHours(week.lines.reduce((sum, line) => sum + (line.hoursSeconds ?? 0), 0));
      case "signer.name":
        return week.signedAt === null ? "" : this.signerName();
      case "signer.date":
        return week.signedAt === null ? "" : formatDate(week.signedAt);
      case "trainee.submitDate":
        return week.submittedAt === null ? "" : formatDate(week.submittedAt);
      case "supervisor.comment":
        return week.supervisorComment.trim();
      case "visit.comment":
        return this.p.visitComment?.trim() ?? "";
      case "day.name":
      case "day.date":
      case "line.text":
      case "line.hours":
      case "line.objective":
      case "line.evidence":
      case "line.kind":
      case "line.feed":
      case "none":
        return "";
    }
  }

  private signerName(): string {
    return this.p.week.signerName ?? this.p.placement.supervisorName;
  }

  private section(section: TemplateSection): PrintSection {
    const lines = this.p.week.lines.filter((line) => section.feeds.includes(line.feed));
    const hasHours = section.columns.some((column) => column.bind === "line.hours");
    return {
      label: section.label,
      columns: section.columns.map((column) => column.label),
      rows: this.rows(section, lines),
      totalHours: hasHours ? formatHours(lines.reduce((sum, line) => sum + (line.hoursSeconds ?? 0), 0)) : null,
    };
  }

  private rows(section: TemplateSection, lines: Line[]): PrintRow[] {
    if (!usesLines(section)) {
      return [{ cells: section.columns.map((column) => this.cell(column, null)), blank: false }];
    }
    if (section.rowMode === "perWeek") {
      return [...lines]
        .sort(compareByDate)
        .map((line) => this.lineRow(section.columns, { date: line.date, line, showDay: true }));
    }
    const rows: PrintRow[] = [];
    for (const day of this.p.week.signedDays ?? this.p.days) {
      const dayLines = lines.filter((line) => line.date === day.date);
      if (dayLines.length === 0) {
        rows.push(this.emptyDayRow(section.columns, day));
        continue;
      }
      dayLines.forEach((line, index) => {
        rows.push(this.lineRow(section.columns, { date: day.date, line, showDay: index === 0 }));
      });
    }
    return rows;
  }

  private emptyDayRow(columns: TemplateField[], day: Day): PrintRow {
    const label = dayLabel(day);
    const cells = columns.map((column): PrintCell => {
      if (column.bind === "line.text") return { text: label, manual: false };
      return this.cell(column, { date: day.date, line: null, showDay: true });
    });
    return { cells, blank: day.type === "blank" };
  }

  private lineRow(columns: TemplateField[], context: RowContext): PrintRow {
    return { cells: columns.map((column) => this.cell(column, context)), blank: false };
  }

  private cell(column: TemplateField, context: RowContext | null): PrintCell {
    const bind = column.bind;
    if (bind === "day.name" || bind === "day.date") {
      if (context === null || context.date === null || !context.showDay) return { text: "", manual: false };
      return { text: bind === "day.name" ? weekdayName(context.date) : formatDate(context.date), manual: false };
    }
    if (bind.startsWith("line.")) {
      const line = context?.line ?? null;
      if (line === null) return { text: "", manual: false };
      return { text: this.lineValue(bind, line), manual: bind === "line.text" && line.kind === "manual" };
    }
    return { text: this.weekValue(bind), manual: false };
  }

  private lineValue(bind: Binding, line: Line): string {
    switch (bind) {
      case "line.text":
        return line.text;
      case "line.hours":
        if (line.hoursSeconds === null) return "";
        return line.hoursManual ? `${formatHours(line.hoursSeconds)} (manual)` : formatHours(line.hoursSeconds);
      case "line.objective":
        return line.objectiveCodes
          .map((code) => (this.retiredCodes.has(code) ? `${code} (Retired)` : code))
          .join(", ");
      case "line.evidence": {
        const first = line.evidence[0];
        if (first === undefined) return "";
        return this.p.placement.practice ? "Sample" : first.url;
      }
      case "line.kind":
        return KIND_LABELS[line.kind];
      case "line.feed":
        return FEED_LABELS[line.feed];
      default:
        return "";
    }
  }

  private block(block: TemplateBlock): PrintBlock {
    return { kind: block.kind, label: block.label, lines: this.blockLines(block) };
  }

  private blockLines(block: TemplateBlock): string[] {
    const { week, placement, visitComment } = this.p;
    if (block.kind === "comment") {
      if (block.role === "supervisor") {
        const comment = week.supervisorComment.trim();
        return comment === "" ? [] : [comment];
      }
      if (block.role === "coordinator") {
        const comment = visitComment?.trim() ?? "";
        return comment === "" ? [] : [comment];
      }
      return [];
    }
    if (block.role === "supervisor") {
      if (week.signedAt === null) return ["Not signed"];
      const name = week.practice
        ? `Practice signature · ${this.signerName()}`
        : `${this.signerName()} · Signed electronically in Avouch`;
      return [name, formatDate(week.signedAt)];
    }
    if (block.role === "trainee") {
      if (week.submittedAt === null) return ["Not submitted"];
      return [placement.traineeName, formatDate(week.submittedAt)];
    }
    return [];
  }

  private seal(): PrintModel["seal"] {
    const { week, verifyUrl } = this.p;
    if (week.fingerprint === null || week.code === null) return null;
    const signedLine =
      week.signedAt === null
        ? `Signed by ${this.signerName()}`
        : `Signed by ${this.signerName()} on ${formatDateTimeUtc(week.signedAt)}`;
    return {
      signedLine,
      fingerprint: week.fingerprint,
      code: week.code,
      verifyUrl: signedVerifyUrl(verifyUrl, week.code),
    };
  }
}

export function layoutWeek(p: PrintableWeek): PrintModel {
  return new WeekLayout(p).build();
}
