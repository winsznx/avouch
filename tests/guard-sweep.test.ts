import { describe, expect, it } from "vitest";

import { toLine } from "../src/core/evidence";
import { guardProposal } from "../src/core/guard";
import { planSweep, runSweep, type MarkerStore } from "../src/core/sweep";
import { weekLabel } from "../src/core/status";
import { eventFixture, placementFixture, weekFixture } from "./fixtures";

const event = eventFixture({
  id: "jira:AV-12:status-moved:1.0",
  kind: "status-moved",
  at: "2025-02-04T09:42:00.000Z",
  fromStatus: "In Progress",
  toStatus: "Done",
});
const line = toLine(event, "Africa/Lagos");

describe("reword guard", () => {
  it("accepts a reword that only uses facts from the evidence", () => {
    expect(guardProposal("Finished the checkout form validation on AV-12 and moved it to Done", line, [event])).toEqual({ ok: true });
  });

  it("rejects an invented number", () => {
    const result = guardProposal("Fixed 14 validation bugs on AV-12", line, [event]);
    expect(result.ok).toBe(false);
  });

  it("rejects a work item key absent from the evidence", () => {
    expect(guardProposal("Finished AV-99 checkout", line, [event]).ok).toBe(false);
  });

  it("rejects an invented date and an invented link", () => {
    expect(guardProposal("Finished checkout on 3 March", line, [event]).ok).toBe(false);
    expect(guardProposal("See https://evil.example.com", line, [event]).ok).toBe(false);
  });

  it("rejects text over the length cap", () => {
    expect(guardProposal("a".repeat(400), line, [event]).ok).toBe(false);
  });

  it("refuses a day with no evidence in the stated words", () => {
    expect(guardProposal("Worked on the API", null, [])).toEqual({
      ok: false,
      reason: "Nothing is recorded for this day. Avouch can't write it for you.",
    });
  });
});

function memoryMarkers(): MarkerStore {
  const claimed = new Set<string>();
  return {
    async claim(marker: string): Promise<boolean> {
      if (claimed.has(marker)) return false;
      claimed.add(marker);
      return true;
    },
  };
}

describe("hourly sweep", () => {
  const placement = placementFixture({ timeZone: "Africa/Lagos", nudgeHour: 16 });

  it("nudges on the last working day after the local hour, once under duplicate runs", async () => {
    // #given Friday 7 Feb 2025, 16:30 in Lagos (15:30 UTC) and no week submitted
    const now = "2025-02-07T15:30:00.000Z";
    const jobs = planSweep({ placement, weeks: [], reportAttested: false, now });
    expect(jobs.map((job) => job.kind)).toEqual(["nudge"]);
    // #when two sweeps run concurrently
    const markers = memoryMarkers();
    const executed: string[] = [];
    const exec = async (job: (typeof jobs)[number]): Promise<void> => {
      executed.push(job.marker);
    };
    await Promise.all([runSweep(jobs, markers, exec), runSweep(jobs, markers, exec)]);
    await runSweep(planSweep({ placement, weeks: [], reportAttested: false, now: "2025-02-07T16:30:00.000Z" }), markers, exec);
    // #then the nudge fires exactly once
    expect(executed).toEqual(["nudge:pl-1:1"]);
  });

  it("does not nudge before the local hour", () => {
    expect(planSweep({ placement, weeks: [], reportAttested: false, now: "2025-02-07T13:00:00.000Z" })).toEqual([]);
  });

  it("reminds once per gap and locks after the amendment window", () => {
    const submitted = weekFixture({ id: "wk-s", status: "submitted", submittedAt: "2025-02-07T10:00:00.000Z" });
    const at49h = planSweep({ placement, weeks: [submitted], reportAttested: false, now: "2025-02-09T11:00:00.000Z" });
    expect(at49h.map((job) => job.marker)).toEqual(["remind:wk-s:1"]);
    const at97h = planSweep({ placement, weeks: [submitted], reportAttested: false, now: "2025-02-11T11:00:00.000Z" });
    expect(at97h.map((job) => job.marker)).toEqual(["remind:wk-s:2"]);

    const signed = weekFixture({ id: "wk-g", status: "signed", signedAt: "2025-02-10T10:00:00.000Z" });
    expect(planSweep({ placement, weeks: [signed], reportAttested: false, now: "2025-02-12T10:00:00.000Z" })).toEqual([]);
    expect(planSweep({ placement, weeks: [signed], reportAttested: false, now: "2025-02-17T10:00:01.000Z" })[0]?.kind).toBe("lock");
    expect(planSweep({ placement, weeks: [signed], reportAttested: true, now: "2025-02-12T10:00:00.000Z" })[0]?.kind).toBe("lock");
  });

  it("closes an unsubmitted week after the submission window", () => {
    const draft = weekFixture({ id: "wk-d", status: "draft" });
    const jobs = planSweep({ placement, weeks: [draft], reportAttested: false, now: "2025-02-24T12:00:00.000Z" });
    expect(jobs.map((job) => job.kind)).toContain("close");
  });

  it("never sweeps practice placements", () => {
    const practice = placementFixture({ practice: true });
    expect(planSweep({ placement: practice, weeks: [], reportAttested: false, now: "2025-02-07T15:30:00.000Z" })).toEqual([]);
  });
});

describe("term strip labels", () => {
  const placement = placementFixture();
  it("labels weeks by state and deadline", () => {
    expect(weekLabel(null, "2025-03-03", "2025-03-09", "2025-02-10", placement, null)).toBe("Upcoming");
    expect(weekLabel(null, "2025-02-03", "2025-02-09", "2025-02-12", placement, null)).toBe("Late");
    expect(weekLabel(null, "2025-02-03", "2025-02-09", "2025-03-01", placement, null)).toBe("Missing");
    expect(weekLabel({ status: "closed" }, "2025-02-03", "2025-02-09", "2025-03-01", placement, null)).toBe("Missing");
    expect(
      weekLabel({ status: "draft" }, "2025-02-03", "2025-02-09", "2025-02-05", placement, [
        { date: "2025-02-03", type: "leave", blankReason: null },
      ]),
    ).toBe("Leave");
  });
});
