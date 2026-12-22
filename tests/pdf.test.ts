import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { PrintModel, PrintRow } from "../src/core/print-model";
import { columnWidths, renderWeekPdf, renderWeeksPdf, wrapText } from "../src/pdf/render";

function rows(count: number): PrintRow[] {
  return Array.from({ length: count }, (_, index) => ({
    cells: [
      { text: `${(index % 28) + 1} Feb 2025`, manual: false },
      {
        text: `Line ${index + 1}: implemented the pagination for the reports endpoint and wrote tests for the edge cases`,
        manual: index % 7 === 0,
      },
      { text: "1.5", manual: false },
      { text: `https://example.atlassian.net/browse/WEB-${index + 1}`, manual: false },
    ],
    blank: index % 11 === 0,
  }));
}

function model(overrides: Partial<PrintModel> = {}): PrintModel {
  return {
    title: "Off-the-job training hours log · Week 3",
    practice: false,
    header: [
      { label: "Apprentice", value: "Ada Okafor" },
      { label: "Week", value: "3 Feb 2025 to 7 Feb 2025" },
    ],
    sections: [
      {
        label: "Off-the-job training",
        columns: ["Date", "Activity", "Hours", "Evidence link"],
        rows: rows(60),
        totalHours: "90",
      },
    ],
    attestation: null,
    blocks: [{ kind: "signature", label: "Confirmed by", lines: ["Brigitte Meier · Signed electronically in Avouch"] }],
    footer: "Week total is the sum of the Hours column.",
    seal: {
      signedLine: "Signed by Brigitte Meier on 10 Feb 2025 09:05 UTC",
      fingerprint: "ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12cd34ef56ab12",
      code: "AVO-7K2Q",
      verifyUrl: "https://example.com/verify?code=AVO-7K2Q",
    },
    ...overrides,
  };
}

const A4 = { width: 595.28, height: 841.89 };

describe("renderWeekPdf", () => {
  it("renders a multi-page A4 PDF", async () => {
    const bytes = await renderWeekPdf(model());
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("%PDF");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThan(1);
    for (const page of doc.getPages()) {
      const size = page.getSize();
      expect(size.width).toBeCloseTo(A4.width, 1);
      expect(size.height).toBeCloseTo(A4.height, 1);
    }
  });

  it("draws characters outside WinAnsi without throwing", async () => {
    const text = "→ “quoted” Größe ✓ 漢字 😀";
    const bytes = await renderWeekPdf(
      model({
        practice: true,
        title: text,
        header: [{ label: "Name der/des Auszubildenden", value: text }],
        sections: [{ label: text, columns: [text], rows: [{ cells: [{ text, manual: true }], blank: false }], totalHours: null }],
        attestation: text,
        blocks: [{ kind: "comment", label: text, lines: [text] }],
        footer: text,
      }),
    );
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it("splits a single cell taller than a page across pages", async () => {
    const long = Array.from({ length: 900 }, (_, index) => `word${index}`).join(" ");
    const bytes = await renderWeekPdf(
      model({ sections: [{ label: "Notes", columns: ["Notes"], rows: [{ cells: [{ text: long, manual: false }], blank: false }], totalHours: null }] }),
    );
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
  });
});

describe("renderWeeksPdf", () => {
  it("puts each week on its own pages", async () => {
    const single = await PDFDocument.load(await renderWeekPdf(model({ sections: [] })));
    const both = await PDFDocument.load(await renderWeeksPdf([model({ sections: [] }), model({ sections: [] })]));
    expect(both.getPageCount()).toBe(single.getPageCount() * 2);
  });

  it("renders an empty list as one page", async () => {
    expect((await PDFDocument.load(await renderWeeksPdf([]))).getPageCount()).toBe(1);
  });
});

describe("wrapText", () => {
  const measure = (value: string): number => value.length;

  it("wraps words and breaks words longer than the width", () => {
    expect(wrapText("aaa bbb ccc", measure, 7)).toEqual(["aaa bbb", "ccc"]);
    expect(wrapText("abcdefghij", measure, 4)).toEqual(["abcd", "efgh", "ij"]);
    expect(wrapText("one\n\ntwo", measure, 10)).toEqual(["one", "", "two"]);
  });

  it("never returns a line wider than the width", () => {
    const out = wrapText("short https://example.atlassian.net/browse/WEB-123456 end", measure, 12);
    for (const piece of out) expect(piece.length).toBeLessThanOrEqual(12);
  });
});

describe("columnWidths", () => {
  it("fills the width, keeps each floor and gives the text column the most room", () => {
    const section = model().sections[0];
    if (section === undefined) throw new Error("Missing section");
    const widths = columnWidths(section, 500, [60, 40, 35, 50]);
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(500, 5);
    [60, 40, 35, 50].forEach((floor, index) => expect(widths[index]).toBeGreaterThanOrEqual(floor));
    expect(Math.max(...widths)).toBe(widths[1]);
  });

  it("shrinks floors proportionally when they cannot all fit", () => {
    const section = model().sections[0];
    if (section === undefined) throw new Error("Missing section");
    const widths = columnWidths(section, 100, [100, 100, 100, 100]);
    expect(widths).toEqual([25, 25, 25, 25]);
  });
});
