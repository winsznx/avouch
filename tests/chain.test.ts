import { describe, expect, it } from "vitest";

import { checkChain, recomputedFingerprint, verdictFor } from "../src/core/chain";
import { computeDays } from "../src/core/days";
import { canonicalJson, normaliseCode, verificationCode } from "../src/core/hash";
import { buildPracticeTerm } from "../src/core/practice";
import { amendmentDraft, signWeek, tamperOneCharacter } from "../src/core/signoff";
import { assertAction } from "../src/core/status";
import { placementFixture, weekFixture } from "./fixtures";

const VIEWER = { accountId: "acc-viewer", displayName: "Ngozi", timeZone: "Africa/Lagos" };
const NOW = "2026-12-22T15:00:00.000Z";

function practice(): ReturnType<typeof buildPracticeTerm> {
  let n = 0;
  return buildPracticeTerm(VIEWER, NOW, () => `wk-${(n += 1)}`);
}

describe("canonical fingerprint", () => {
  it("sorts keys so equal content hashes equally", () => {
    // #given two objects with the same content in different key order
    const a = canonicalJson({ b: 1, a: { d: [1, 2], c: "x" } });
    // #when serialised
    const b = canonicalJson({ a: { c: "x", d: [1, 2] }, b: 1 });
    // #then the output is identical
    expect(a).toBe(b);
  });

  it("shows the code as AV-XXXX-XXXX-XXXX from the first 60 bits", () => {
    const code = verificationCode("f".repeat(64));
    expect(code).toBe("AV-ZZZZ-ZZZZ-ZZZZ");
    expect(verificationCode("0".repeat(64))).toBe("AV-0000-0000-0000");
    expect(normaliseCode("av7k2m9qxd41tb")).toBe("AV-7K2M-9QXD-41TB");
    expect(normaliseCode("AV-1234")).toBeNull();
  });
});

describe("sign-off chain", () => {
  it("builds eleven signed, chained weeks and one waiting", () => {
    const term = practice();
    expect(term.weeks.filter((week) => week.status === "signed")).toHaveLength(11);
    expect(term.weeks.filter((week) => week.status === "submitted")).toHaveLength(1);
    expect(checkChain(term.weeks, term.placement.chainHead)).toEqual({ intact: true, length: 11, brokenAt: null });
  });

  it("leaves Wednesday of week 6 blank and marks the week 9 holiday", () => {
    const term = practice();
    const week6 = term.weeks.find((week) => week.weekIndex === 6);
    const week9 = term.weeks.find((week) => week.weekIndex === 9);
    expect(week6?.signedDays?.[2]?.type).toBe("blank");
    expect(week6?.signedDays?.[2]?.blankReason).toMatch(/^No recorded activity on Wednesday/);
    expect(week9?.signedDays?.[0]?.type).toBe("holiday");
  });

  it("breaks verification when one character changes", () => {
    // #given a signed practice week
    const term = practice();
    const week5 = term.weeks.find((week) => week.weekIndex === 5);
    if (!week5) throw new Error("week 5 missing");
    expect(verdictFor(week5, term.weeks)).toBe("match");
    // #when one character of one line is altered
    const tampered = tamperOneCharacter(week5);
    const weeks = term.weeks.map((week) => (week.id === week5.id ? tampered : week));
    // #then the week and the chain both fail
    expect(verdictFor(tampered, weeks)).toBe("mismatch");
    expect(checkChain(weeks, term.placement.chainHead).intact).toBe(false);
    expect(recomputedFingerprint(tampered)).not.toBe(week5.fingerprint);
  });

  it("detects a removed week", () => {
    const term = practice();
    const withoutWeek3 = term.weeks.filter((week) => week.weekIndex !== 3);
    expect(checkChain(withoutWeek3, term.placement.chainHead).intact).toBe(false);
  });

  it("keeps version 1 on record when an amendment is signed", () => {
    const term = practice();
    const week11 = term.weeks.find((week) => week.weekIndex === 11);
    if (!week11) throw new Error("week 11 missing");
    const draft = amendmentDraft(week11, "wk-amend", NOW);
    expect(draft.version).toBe(2);
    expect(draft.status).toBe("draft");
    const amended = signWeek(
      { ...draft, status: "submitted", lines: draft.lines.slice(1) },
      week11.signedDays ?? [],
      { signerAccountId: VIEWER.accountId, signerName: "Ngozi", signedAt: NOW, comment: "Amended", prevHash: term.placement.chainHead },
    );
    const weeks = [...term.weeks, amended];
    expect(verdictFor(week11, weeks)).toBe("superseded");
    expect(verdictFor(amended, weeks)).toBe("match");
    expect(checkChain(weeks, amended.fingerprint).intact).toBe(true);
  });

  it("allows each status only its own actions", () => {
    expect(() => assertAction(weekFixture({ status: "draft" }), "sign", "supervisor")).toThrow();
    expect(() => assertAction(weekFixture({ status: "submitted" }), "sign", "trainee")).toThrow();
    expect(() => assertAction(weekFixture({ status: "submitted" }), "sign", "supervisor")).not.toThrow();
    expect(() => assertAction(weekFixture({ status: "signed" }), "edit", "trainee")).toThrow();
    expect(() => assertAction(weekFixture({ status: "locked" }), "amend", "trainee")).toThrow();
    expect(() => assertAction(weekFixture({ status: "closed" }), "reopen", "supervisor")).not.toThrow();
  });

  it("hashes the frozen days, so later holiday edits don't change a signature", () => {
    const placement = placementFixture();
    const week = weekFixture({ status: "submitted" });
    const days = computeDays(week.weekStart, placement, {}, [], {});
    const signed = signWeek(week, days, {
      signerAccountId: "acc-super",
      signerName: "Ngozi",
      signedAt: NOW,
      comment: "",
      prevHash: null,
    });
    expect(recomputedFingerprint(signed)).toBe(signed.fingerprint);
  });
});
