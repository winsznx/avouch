import { describe, expect, it } from "vitest";
import { layoutWeek } from "../src/core/print";
import type { PrintModel, PrintSection } from "../src/core/print-model";
import type { Template } from "../src/core/template";
import type { Day, Line, Objective, Week } from "../src/core/types";
import type { PlacementSummary, PrintableWeek } from "../src/shared/api";
import { IHK_TEMPLATE } from "../templates/ihk";
import { OFFJOB_TEMPLATE } from "../templates/offjob";
import { SIWES_TEMPLATE } from "../templates/siwes";

function line(overrides: Partial<Line> & Pick<Line, "id" | "date" | "text">): Line {
  return {
    kind: "evidence",
    originalText: null,
    hoursSeconds: 3600,
    hoursManual: false,
    objectiveCodes: [],
    evidence: [
      {
        id: `ev-${overrides.id}`,
        source: "jira",
        url: `https://example.atlassian.net/browse/${overrides.id.toUpperCase()}`,
        at: `${overrides.date}T10:00:00Z`,
        title: overrides.text,
      },
    ],
    eventIds: [`ev-${overrides.id}`],
    feed: "work",
    edited: false,
    vanished: false,
    ...overrides,
  };
}

const DAYS: Day[] = [
  { date: "2025-02-03", type: "worked", blankReason: null },
  { date: "2025-02-04", type: "worked", blankReason: null },
  { date: "2025-02-05", type: "blank", blankReason: "No evidence, trainee shadowed a colleague" },
  { date: "2025-02-06", type: "school", blankReason: null },
  { date: "2025-02-07", type: "worked", blankReason: null },
];

const LINES: Line[] = [
  line({ id: "l1", date: "2025-02-03", text: "Fixed login redirect bug", objectiveCodes: ["3.1", "4.2"] }),
  line({ id: "l2", date: "2025-02-03", text: "Reviewed pull request for search", hoursSeconds: 5400 }),
  line({
    id: "l3",
    date: "2025-02-04",
    text: "Safety briefing",
    kind: "manual",
    evidence: [],
    eventIds: [],
    hoursSeconds: 1800,
    hoursManual: true,
    feed: "instruction",
  }),
  line({ id: "l4", date: "2025-02-07", text: "Wrote release notes", feed: "offJob", hoursSeconds: null }),
];

const OBJECTIVES: Objective[] = [
  { id: "o1", placementId: "p1", code: "3.1", title: "Debugging", description: "", retired: false },
  { id: "o2", placementId: "p1", code: "4.2", title: "Legacy tooling", description: "", retired: true },
];

function placement(template: Template, practice = false): PlacementSummary {
  return {
    id: "p1",
    practice,
    traineeAccountId: "acc-trainee",
    traineeName: "Ada Okafor",
    supervisorAccountId: "acc-supervisor",
    supervisorName: "Brigitte Meier",
    coordinatorAccountId: null,
    coordinatorName: null,
    templateId: template.id,
    startDate: "2025-01-06",
    endDate: "2025-06-27",
    timeZone: "Europe/Berlin",
    workingDays: [1, 2, 3, 4, 5],
    confluenceEnabled: true,
    jiraProjectKey: "WEB",
    confluenceSpaceKey: "ENG",
    department: "Web platform",
    trainingYear: "2",
    weekCount: 25,
  };
}

function week(template: Template, overrides: Partial<Week> = {}): Week {
  return {
    id: "w5",
    placementId: "p1",
    practice: false,
    weekIndex: 5,
    version: 1,
    weekStart: "2025-02-03",
    weekEnd: "2025-02-07",
    status: "signed",
    templateId: template.id,
    templateVersion: template.version,
    lines: LINES,
    dayOverrides: { "2025-02-06": "school" },
    excludedByDay: {},
    supervisorComment: "Good week.",
    returnComment: null,
    returnedBy: null,
    submittedAt: "2025-02-07T16:00:00Z",
    signedAt: "2025-02-10T09:05:00Z",
    signerAccountId: "acc-supervisor",
    signerName: "Brigitte Meier",
    fingerprint: "ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12",
    prevHash: null,
    code: "AVO-7K2Q",
    signedDays: null,
    reopenReason: null,
    supersededBy: null,
    reviewIssueKey: "WEB-12",
    confluencePageId: null,
    gatheredAt: "2025-02-07T15:00:00Z",
    eventCount: 12,
    excludedCount: 0,
    updatedAt: "2025-02-10T09:05:00Z",
    ...overrides,
  };
}

function printable(template: Template, overrides: Partial<PrintableWeek> = {}): PrintableWeek {
  return {
    week: week(template),
    days: DAYS,
    placement: placement(template),
    template,
    objectives: OBJECTIVES,
    visitComment: "Visited on 12 Feb, progressing well.",
    verifyUrl: "https://example.com/verify",
    ...overrides,
  };
}

function section(model: PrintModel, label: string): PrintSection {
  const found = model.sections.find((candidate) => candidate.label === label);
  if (found === undefined) throw new Error(`Missing section ${label}`);
  return found;
}

function column(target: PrintSection, label: string): string[] {
  const index = target.columns.indexOf(label);
  if (index < 0) throw new Error(`Missing column ${label}`);
  return target.rows.map((row) => row.cells[index]?.text ?? "");
}

describe("layoutWeek with SIWES", () => {
  const model = layoutWeek(printable(SIWES_TEMPLATE));
  const daily = section(model, "Description of work done");

  it("prints one row per line and the day cells on the first line only", () => {
    expect(column(daily, "Day")).toEqual(["Monday", "", "Tuesday", "Wednesday", "Thursday", "Friday"]);
    expect(column(daily, "Date")[0]).toBe("3 Feb 2025");
    expect(column(daily, "Date")[1]).toBe("");
  });

  it("shows the blank reason on a blank day and marks the row blank", () => {
    const wednesday = daily.rows[3];
    expect(wednesday?.blank).toBe(true);
    expect(wednesday?.cells[2]?.text).toBe("No evidence, trainee shadowed a colleague");
  });

  it("labels off days without marking them blank", () => {
    expect(daily.rows[4]?.cells[2]?.text).toBe("School day");
    expect(daily.rows[4]?.blank).toBe(false);
  });

  it("flags manual lines", () => {
    expect(daily.rows[2]?.cells[2]).toEqual({ text: "Safety briefing", manual: true });
    expect(daily.rows[0]?.cells[2]?.manual).toBe(false);
  });

  it("prints the header, summary and seal", () => {
    expect(model.title).toBe("SIWES weekly logbook · Week 5");
    expect(model.header).toEqual([
      { label: "Name of student", value: "Ada Okafor" },
      { label: "Week ending", value: "7 Feb 2025" },
      { label: "Department/Section", value: "Web platform" },
    ]);
    expect(section(model, "Weekly summary").rows[0]?.cells[0]?.text).toContain("Fixed login redirect bug");
    expect(section(model, "Sketches/diagrams").rows[0]?.cells[0]?.text).toBe("");
    expect(model.seal).toEqual({
      signedLine: "Signed by Brigitte Meier on 10 Feb 2025 09:05 UTC",
      fingerprint: "ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12",
      code: "AVO-7K2Q",
      verifyUrl: "https://example.com/verify?code=AVO-7K2Q",
    });
  });

  it("fills comment and signature blocks", () => {
    expect(model.blocks).toEqual([
      { kind: "comment", label: "Comment by industry-based supervisor", lines: ["Good week."] },
      {
        kind: "signature",
        label: "Name, Signature, Date",
        lines: ["Brigitte Meier · Signed electronically in Avouch", "10 Feb 2025"],
      },
      {
        kind: "comment",
        label: "Comment by institution-based supervisor",
        lines: ["Visited on 12 Feb, progressing well."],
      },
    ]);
  });

  it("uses the frozen day list of a signed week", () => {
    const frozen: Day[] = [{ date: "2025-02-03", type: "worked", blankReason: null }];
    const signed = layoutWeek(printable(SIWES_TEMPLATE, { week: week(SIWES_TEMPLATE, { signedDays: frozen }) }));
    expect(column(section(signed, "Description of work done"), "Day")).toEqual(["Monday", ""]);
  });
});

describe("layoutWeek with IHK", () => {
  const model = layoutWeek(printable(IHK_TEMPLATE));

  it("prints the Anlage 3b header labels exactly", () => {
    expect(model.header).toEqual([
      { label: "Name der/des Auszubildenden", value: "Ada Okafor" },
      { label: "Ausbildungsjahr", value: "2" },
      { label: "Gegebenenfalls ausbildende Abteilung", value: "Web platform" },
      { label: "Ausbildungswoche vom", value: "3 Feb 2025" },
      { label: "bis", value: "7 Feb 2025" },
    ]);
  });

  it("prints the Anlage 3b sections and columns exactly", () => {
    expect(model.sections.map((s) => s.label)).toEqual([
      "Betriebliche Tätigkeiten",
      "Unterweisungen bzw. überbetriebliche Unterweisungen (z. B. im Handwerk), betrieblicher Unterricht, sonstige Schulungen",
      "Themen des Berufsschulunterrichts",
    ]);
    for (const printed of model.sections) {
      expect(printed.columns).toEqual([printed.label, "Stunden", "Laufende Nummer: Bezug zum Ausbildungsrahmenplan"]);
    }
    expect(model.attestation).toBe(
      "Durch die nachfolgende Unterschrift wird die Richtigkeit und Vollständigkeit der obigen Angaben bestätigt.",
    );
    expect(model.blocks.map((block) => block.label)).toEqual([
      "Datum, Unterschrift Auszubildende/r",
      "Datum, Unterschrift Ausbildender oder Ausbilderin/Ausbilder",
    ]);
  });

  it("routes lines by feed and totals hours", () => {
    const work = section(model, "Betriebliche Tätigkeiten");
    expect(column(work, "Betriebliche Tätigkeiten")).toEqual([
      "Fixed login redirect bug",
      "Reviewed pull request for search",
      "Wrote release notes",
    ]);
    expect(column(work, "Stunden")).toEqual(["1", "1.5", ""]);
    expect(work.totalHours).toBe("2.5");
    expect(section(model, "Themen des Berufsschulunterrichts").rows).toEqual([]);
  });

  it("marks retired objectives", () => {
    const work = section(model, "Betriebliche Tätigkeiten");
    expect(column(work, "Laufende Nummer: Bezug zum Ausbildungsrahmenplan")[0]).toBe("3.1, 4.2 (Retired)");
  });

  it("suffixes manual hours", () => {
    const instruction = model.sections[1];
    expect(instruction?.rows[0]?.cells[1]?.text).toBe("0.5 (manual)");
  });

  it("prints a renamed column from a duplicated template", () => {
    const copy: Template = {
      ...IHK_TEMPLATE,
      id: "ihk-copy",
      builtIn: false,
      sections: IHK_TEMPLATE.sections.map((s) => ({
        ...s,
        columns: s.columns.map((c) => (c.bind === "line.hours" ? { ...c, label: "Zeit (h)" } : c)),
      })),
    };
    const printed = layoutWeek(printable(copy));
    expect(printed.sections[0]?.columns).toContain("Zeit (h)");
    expect(printed.sections[0]?.columns).not.toContain("Stunden");
    expect(IHK_TEMPLATE.sections[0]?.columns[1]?.label).toBe("Stunden");
  });
});

describe("layoutWeek edge cases", () => {
  it("shows unsigned and unsubmitted states", () => {
    const draft = week(IHK_TEMPLATE, {
      status: "draft",
      submittedAt: null,
      signedAt: null,
      signerName: null,
      fingerprint: null,
      code: null,
    });
    const model = layoutWeek(printable(IHK_TEMPLATE, { week: draft }));
    expect(model.blocks.map((block) => block.lines)).toEqual([["Not submitted"], ["Not signed"]]);
    expect(model.seal).toBeNull();
  });

  it("marks practice signatures and sample evidence", () => {
    const practiceWeek = week(OFFJOB_TEMPLATE, { practice: true, signerName: "Sample supervisor" });
    const model = layoutWeek(
      printable(OFFJOB_TEMPLATE, { week: practiceWeek, placement: placement(OFFJOB_TEMPLATE, true) }),
    );
    expect(model.practice).toBe(true);
    expect(model.blocks[0]?.lines[0]).toBe("Practice signature · Sample supervisor");
    const log = section(model, "Off-the-job training");
    expect(column(log, "Evidence link")).toEqual(["Sample", "Sample", "", "Sample"]);
    expect(column(log, "Type of training")).toEqual(["Work", "Work", "Instruction", "Off-the-job"]);
  });

  it("appends the code to a verify URL that has a query", () => {
    const model = layoutWeek(printable(IHK_TEMPLATE, { verifyUrl: "https://example.com/verify?site=a" }));
    expect(model.seal?.verifyUrl).toBe("https://example.com/verify?site=a&code=AVO-7K2Q");
  });

  it("leaves verify URL null when there is none", () => {
    const model = layoutWeek(printable(IHK_TEMPLATE, { verifyUrl: null }));
    expect(model.seal?.verifyUrl).toBeNull();
  });
});

describe("reopened weeks", () => {
  it("prints Signed late with the reopen reason", () => {
    // #given a week a supervisor reopened after it closed
    const reopened = printable(SIWES_TEMPLATE, { week: week(SIWES_TEMPLATE, { reopenReason: "Trainee was in hospital" }) });
    // #when it is laid out
    const model = layoutWeek(reopened);
    // #then the header carries the late note
    expect(model.header).toContainEqual({ label: "Signed late", value: "Trainee was in hospital" });
  });
});
