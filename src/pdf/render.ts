import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Color, PDFFont, PDFPage } from "pdf-lib";
import type { PrintModel, PrintSection } from "../core/print-model";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 40;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const TOP = PAGE_HEIGHT - MARGIN;
const BOTTOM = MARGIN;
const PAD = 4;
const BODY_SIZE = 9;
const MONO_SIZE = 8;
const TITLE_SIZE = 14;
const SECTION_SIZE = 10;
const SMALL_SIZE = 7;
const LINE_FACTOR = 1.3;
const MIN_COLUMN_WIDTH = 32;
const MAX_FLOOR_SHARE = 0.25;
const BLOCK_MIN_LINES = 3;
const PRACTICE_BANNER = "Practice data. Sample trainee, sample weeks.";
const MANUAL_SUFFIX = " [manual]";

const INK = rgb(0, 0, 0);
const RULE = rgb(0.35, 0.35, 0.35);
const SHADE = rgb(0.92, 0.92, 0.92);
const BLANK_SHADE = rgb(0.97, 0.97, 0.97);
const BANNER_FILL = rgb(1, 0.95, 0.75);
const MUTED = rgb(0.4, 0.4, 0.4);

const ASCII_FALLBACKS: Record<string, string> = {
  "\u2192": "->",
  "\u2190": "<-",
  "\u2194": "<->",
  "\u21D2": "=>",
  "\u201C": '"',
  "\u201D": '"',
  "\u201E": '"',
  "\u00AB": '"',
  "\u00BB": '"',
  "\u2018": "'",
  "\u2019": "'",
  "\u201A": "'",
  "\u2013": "-",
  "\u2014": "-",
  "\u2212": "-",
  "\u2026": "...",
  "\u2022": "*",
  "\u2713": "v",
  "\u2714": "v",
  "\u2717": "x",
  "\u2718": "x",
  "\u00A0": " ",
  "\u2009": " ",
  "\u202F": " ",
  "\t": "  ",
};

type FontKind = "regular" | "bold" | "mono";

interface Cell {
  text: string;
  shade?: boolean;
}

interface RowStyle {
  font: FontKind;
  size: number;
  fill: Color | null;
}

export function wrapText(text: string, measure: (value: string) => number, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(" ").filter((word) => word !== "");
    let current = "";
    for (const word of words) {
      const candidate = current === "" ? word : `${current} ${word}`;
      if (measure(candidate) <= width) {
        current = candidate;
        continue;
      }
      if (current !== "") out.push(current);
      current = "";
      for (const piece of breakWord(word, measure, width)) {
        if (current !== "") out.push(current);
        current = piece;
      }
    }
    out.push(current);
  }
  return out;
}

function breakWord(word: string, measure: (value: string) => number, width: number): string[] {
  if (measure(word) <= width) return [word];
  const pieces: string[] = [];
  let piece = "";
  for (const char of Array.from(word)) {
    if (piece !== "" && measure(piece + char) > width) {
      pieces.push(piece);
      piece = "";
    }
    piece += char;
  }
  if (piece !== "") pieces.push(piece);
  return pieces;
}

function columnWeight(section: PrintSection, index: number): number {
  const header = Math.min((section.columns[index] ?? "").length * 0.5, 30);
  let content = 0;
  for (const row of section.rows) {
    const text = row.cells[index]?.text ?? "";
    const length = /^https?:\/\//.test(text) ? Math.min(text.length, 24) : Math.min(text.length, 70);
    content = Math.max(content, length);
  }
  return Math.max(header, content, 4);
}

export function columnWidths(section: PrintSection, total: number, minimums: number[]): number[] {
  const count = section.columns.length;
  if (count === 0) return [];
  const weights = section.columns.map((_, index) => columnWeight(section, index));
  const floors = section.columns.map((_, index) => Math.max(minimums[index] ?? 0, MIN_COLUMN_WIDTH));
  const floorSum = floors.reduce((a, b) => a + b, 0);
  if (floorSum >= total) return floors.map((floor) => (floor / floorSum) * total);
  const pinned = new Set<number>();
  let widths = weights.map(() => 0);
  for (let pass = 0; pass < count; pass += 1) {
    const free = total - [...pinned].reduce((sum, index) => sum + (floors[index] ?? 0), 0);
    const freeWeight = weights.reduce((sum, weight, index) => (pinned.has(index) ? sum : sum + weight), 0);
    widths = weights.map((weight, index) => (pinned.has(index) ? (floors[index] ?? 0) : (weight / freeWeight) * free));
    const before = pinned.size;
    widths.forEach((width, index) => {
      if (width < (floors[index] ?? 0)) pinned.add(index);
    });
    if (pinned.size === before) break;
  }
  return widths;
}

function withManualSuffix(text: string): string {
  return text.trimEnd().endsWith(MANUAL_SUFFIX.trim()) ? text : `${text}${MANUAL_SUFFIX}`;
}

class Renderer {
  private page: PDFPage | null = null;
  private y = TOP;
  private model: PrintModel | null = null;
  private readonly charsets: Record<FontKind, Set<number>>;

  constructor(
    private readonly doc: PDFDocument,
    private readonly fonts: Record<FontKind, PDFFont>,
  ) {
    this.charsets = {
      regular: new Set(fonts.regular.getCharacterSet()),
      bold: new Set(fonts.bold.getCharacterSet()),
      mono: new Set(fonts.mono.getCharacterSet()),
    };
  }

  static async create(doc: PDFDocument): Promise<Renderer> {
    const [regular, bold, mono] = await Promise.all([
      doc.embedFont(StandardFonts.Helvetica),
      doc.embedFont(StandardFonts.HelveticaBold),
      doc.embedFont(StandardFonts.Courier),
    ]);
    return new Renderer(doc, { regular, bold, mono });
  }

  renderEmpty(): void {
    this.model = null;
    this.newPage(false);
    this.paragraph("No weeks to print.", "regular", BODY_SIZE);
  }

  render(model: PrintModel): void {
    this.model = model;
    this.newPage(false);
    this.paragraph(model.title, "bold", TITLE_SIZE);
    this.y -= 6;
    this.headerGrid(model.header);
    for (const section of model.sections) this.section(section);
    if (model.attestation !== null && model.attestation.trim() !== "") {
      this.y -= 4;
      this.paragraph(model.attestation, "regular", BODY_SIZE);
      this.y -= 6;
    }
    for (const block of model.blocks) this.block(block.label, block.lines);
    if (model.footer.trim() !== "") {
      this.y -= 4;
      this.paragraph(model.footer, "regular", SMALL_SIZE, MUTED);
    }
    if (model.seal !== null) this.seal(model.seal);
  }

  numberPages(): void {
    const pages = this.doc.getPages();
    pages.forEach((page, index) => {
      const label = `Page ${index + 1} of ${pages.length}`;
      const width = this.fonts.regular.widthOfTextAtSize(label, SMALL_SIZE);
      page.drawText(label, {
        x: (PAGE_WIDTH - width) / 2,
        y: BOTTOM / 2,
        font: this.fonts.regular,
        size: SMALL_SIZE,
        color: MUTED,
      });
    });
  }

  private sanitise(text: string, kind: FontKind): string {
    const charset = this.charsets[kind];
    let out = "";
    for (const char of Array.from(text.normalize("NFC").replace(/\r\n?/g, "\n"))) {
      const fallback = ASCII_FALLBACKS[char];
      if (fallback !== undefined) {
        out += fallback;
        continue;
      }
      if (char === "\n") {
        out += char;
        continue;
      }
      const code = char.codePointAt(0);
      if (code === undefined || code < 0x20) continue;
      out += charset.has(code) ? char : "?";
    }
    return out;
  }

  private lines(text: string, kind: FontKind, size: number, width: number): string[] {
    const font = this.fonts[kind];
    return wrapText(this.sanitise(text, kind), (value) => font.widthOfTextAtSize(value, size), width);
  }

  private currentPage(): PDFPage {
    return this.page ?? this.newPage(false);
  }

  private newPage(continuation: boolean): PDFPage {
    const page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.page = page;
    this.y = TOP;
    if (this.model?.practice === true) this.banner(page);
    if (continuation && this.model !== null) {
      this.paragraph(this.model.title, "regular", SMALL_SIZE, MUTED);
      this.y -= 4;
    }
    return page;
  }

  private banner(page: PDFPage): void {
    const lines = this.lines(PRACTICE_BANNER, "bold", BODY_SIZE, CONTENT_WIDTH - PAD * 2);
    const height = lines.length * BODY_SIZE * LINE_FACTOR + PAD * 2;
    page.drawRectangle({
      x: MARGIN,
      y: this.y - height,
      width: CONTENT_WIDTH,
      height,
      color: BANNER_FILL,
      borderColor: RULE,
      borderWidth: 0.5,
    });
    this.drawLines(page, lines, MARGIN + PAD, this.y - PAD, "bold", BODY_SIZE, INK);
    this.y -= height + 8;
  }

  private drawLines(
    page: PDFPage,
    lines: string[],
    x: number,
    top: number,
    kind: FontKind,
    size: number,
    color: Color,
  ): void {
    const lineHeight = size * LINE_FACTOR;
    lines.forEach((line, index) => {
      if (line === "") return;
      page.drawText(line, { x, y: top - size - index * lineHeight + 1, font: this.fonts[kind], size, color });
    });
  }

  private paragraph(text: string, kind: FontKind, size: number, color: Color = INK): void {
    const lineHeight = size * LINE_FACTOR;
    for (const line of this.lines(text, kind, size, CONTENT_WIDTH)) {
      if (this.y - lineHeight < BOTTOM) this.newPage(true);
      this.drawLines(this.currentPage(), [line], MARGIN, this.y, kind, size, color);
      this.y -= lineHeight;
    }
  }

  private freshCapacity(size: number): number {
    return Math.floor((TOP - 80 - BOTTOM - PAD * 2) / (size * LINE_FACTOR));
  }

  private availableLines(lineHeight: number): number {
    return Math.floor((this.y - BOTTOM - PAD * 2) / lineHeight);
  }

  private row(cells: Cell[], widths: number[], style: RowStyle, onBreak: (() => void) | null): void {
    const lineHeight = style.size * LINE_FACTOR;
    const wrapped = cells.map((cell, index) =>
      this.lines(cell.text, style.font, style.size, Math.max((widths[index] ?? 0) - PAD * 2, 1)),
    );
    const total = Math.max(1, ...wrapped.map((lines) => lines.length));
    let offset = 0;
    while (offset < total) {
      const available = this.availableLines(lineHeight);
      const wouldSplit = offset === 0 && total > available && total <= this.freshCapacity(style.size);
      if (available < 1 || wouldSplit) {
        this.newPage(true);
        onBreak?.();
      }
      const chunk = Math.max(1, Math.min(this.availableLines(lineHeight), total - offset));
      const height = chunk * lineHeight + PAD * 2;
      const page = this.currentPage();
      let x = MARGIN;
      cells.forEach((cell, index) => {
        const width = widths[index] ?? 0;
        const fill = cell.shade === true ? BLANK_SHADE : style.fill;
        page.drawRectangle({
          x,
          y: this.y - height,
          width,
          height,
          borderColor: RULE,
          borderWidth: 0.5,
          ...(fill === null ? {} : { color: fill }),
        });
        const slice = (wrapped[index] ?? []).slice(offset, offset + chunk);
        this.drawLines(page, slice, x + PAD, this.y - PAD, style.font, style.size, INK);
        x += width;
      });
      this.y -= height;
      offset += chunk;
      if (offset < total) {
        this.newPage(true);
        onBreak?.();
      }
    }
  }

  private headerGrid(header: PrintModel["header"]): void {
    if (header.length === 0) return;
    const widths = [CONTENT_WIDTH * 0.35, CONTENT_WIDTH * 0.65];
    for (const field of header) {
      this.row(
        [{ text: field.label, shade: true }, { text: field.value }],
        widths,
        { font: "regular", size: BODY_SIZE, fill: null },
        null,
      );
    }
    this.y -= 10;
  }

  private longestWord(text: string, kind: FontKind): number {
    const font = this.fonts[kind];
    return this.sanitise(text, kind)
      .split(/\s+/)
      .reduce((widest, word) => Math.max(widest, font.widthOfTextAtSize(word, BODY_SIZE)), 0);
  }

  private columnMinimums(section: PrintSection): number[] {
    const cap = CONTENT_WIDTH * MAX_FLOOR_SHARE;
    return section.columns.map((label, index) => {
      let widest = this.longestWord(label, "bold");
      for (const row of section.rows) widest = Math.max(widest, this.longestWord(row.cells[index]?.text ?? "", "regular"));
      return Math.min(widest + PAD * 2 + 1, cap);
    });
  }

  private section(section: PrintSection): void {
    if (section.columns.length === 0) return;
    const widths = columnWidths(section, CONTENT_WIDTH, this.columnMinimums(section));
    const minimum = SECTION_SIZE * LINE_FACTOR + (BODY_SIZE * LINE_FACTOR + PAD * 2) * 2;
    if (this.y - minimum < BOTTOM) this.newPage(true);
    this.paragraph(section.label, "bold", SECTION_SIZE);
    this.y -= 2;
    const headerRow = (): void =>
      this.row(
        section.columns.map((label) => ({ text: label })),
        widths,
        { font: "bold", size: BODY_SIZE, fill: SHADE },
        null,
      );
    const continuedHeader = (): void => {
      this.paragraph(`${section.label} (continued)`, "bold", BODY_SIZE);
      headerRow();
    };
    headerRow();
    const rows = section.rows.length > 0 ? section.rows : [{ cells: [], blank: false }];
    for (const row of rows) {
      const cells = section.columns.map((_, index): Cell => {
        const cell = row.cells[index];
        const text = cell === undefined ? "" : cell.manual ? withManualSuffix(cell.text) : cell.text;
        return { text, shade: row.blank };
      });
      this.row(cells, widths, { font: "regular", size: BODY_SIZE, fill: null }, continuedHeader);
    }
    if (section.totalHours !== null) {
      this.row(
        [{ text: `Total: ${section.totalHours}` }],
        [CONTENT_WIDTH],
        { font: "bold", size: BODY_SIZE, fill: SHADE },
        null,
      );
    }
    this.y -= 12;
  }

  private block(label: string, lines: string[]): void {
    const minimum = BODY_SIZE * LINE_FACTOR * (BLOCK_MIN_LINES + 1) + PAD * 4;
    if (this.y - minimum < BOTTOM) this.newPage(true);
    this.row([{ text: label }], [CONTENT_WIDTH], { font: "bold", size: BODY_SIZE, fill: SHADE }, null);
    const padding = "\n".repeat(Math.max(BLOCK_MIN_LINES - Math.max(lines.length, 1), 0));
    this.row(
      [{ text: lines.join("\n") + padding }],
      [CONTENT_WIDTH],
      { font: "regular", size: BODY_SIZE, fill: null },
      null,
    );
    this.y -= 8;
  }

  private seal(seal: NonNullable<PrintModel["seal"]>): void {
    const width = CONTENT_WIDTH - PAD * 2;
    const signed = this.lines(seal.signedLine, "bold", BODY_SIZE, width);
    const fingerprint = this.lines(`Fingerprint: ${seal.fingerprint}`, "mono", MONO_SIZE, width);
    const code = this.lines(`Code: ${seal.code}`, "mono", MONO_SIZE, width);
    const verify =
      seal.verifyUrl === null ? [] : this.lines(`Verify: ${seal.verifyUrl}`, "regular", BODY_SIZE, width);
    const height =
      (signed.length + verify.length) * BODY_SIZE * LINE_FACTOR +
      (fingerprint.length + code.length) * MONO_SIZE * LINE_FACTOR +
      PAD * 4;
    if (this.y - height - 8 < BOTTOM) this.newPage(true);
    this.y -= 8;
    const page = this.currentPage();
    const top = this.y;
    page.drawRectangle({
      x: MARGIN,
      y: top - height,
      width: CONTENT_WIDTH,
      height,
      borderColor: INK,
      borderWidth: 1,
    });
    let cursor = top - PAD;
    const put = (lines: string[], kind: FontKind, size: number): void => {
      this.drawLines(page, lines, MARGIN + PAD, cursor, kind, size, INK);
      cursor -= lines.length * size * LINE_FACTOR;
    };
    put(signed, "bold", BODY_SIZE);
    cursor -= PAD;
    put(fingerprint, "mono", MONO_SIZE);
    put(code, "mono", MONO_SIZE);
    cursor -= PAD;
    put(verify, "regular", BODY_SIZE);
    this.y = top - height;
  }
}

async function renderAll(models: PrintModel[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const renderer = await Renderer.create(doc);
  if (models.length === 0) renderer.renderEmpty();
  for (const model of models) renderer.render(model);
  renderer.numberPages();
  return doc.save();
}

export async function renderWeekPdf(model: PrintModel): Promise<Uint8Array> {
  return renderAll([model]);
}

export async function renderWeeksPdf(models: PrintModel[]): Promise<Uint8Array> {
  return renderAll(models);
}
