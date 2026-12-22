import { describe, expect, it } from "vitest";

import { weekRangeUtc, zonedDate } from "../src/core/dates";
import { computeDays } from "../src/core/days";
import { applyExclusions, emptyExclusions, mergeLines, reconcile, sourceObjectOf, toLines } from "../src/core/evidence";
import {
  changelogEvents,
  commentEvents,
  issueCreatedEvents,
  pageVersionEvents,
  parseCqlResults,
  parseIssue,
  worklogEvents,
} from "../src/core/parse";
import { ME, SITE, eventFixture, placementFixture } from "./fixtures";

const TZ = "Africa/Lagos";
const { from, to } = weekRangeUtc("2025-02-03", TZ);

const rawIssue = {
  id: "10012",
  key: "AV-12",
  fields: {
    summary: "Checkout form validation",
    created: "2025-01-20T09:00:00.000+0100",
    project: { key: "AV" },
    creator: { accountId: ME },
  },
};

function gatherFixture(): ReturnType<typeof toLines> {
  const issue = parseIssue(rawIssue);
  if (!issue) throw new Error("fixture issue did not parse");
  const ctx = { issue, accountId: ME, siteUrl: SITE, from, to };
  const events = [
    ...issueCreatedEvents(ctx),
    ...changelogEvents(ctx, {
      values: [
        {
          id: "501",
          author: { accountId: ME },
          created: "2025-02-04T10:42:00.000+0100",
          items: [{ field: "status", fieldId: "status", fromString: "In Progress", toString: "Done" }],
        },
        {
          id: "502",
          author: { accountId: "someone-else" },
          created: "2025-02-04T11:00:00.000+0100",
          items: [{ field: "status", fieldId: "status", fromString: "Done", toString: "Reopened" }],
        },
      ],
    }),
    ...commentEvents(ctx, {
      comments: [{ id: "900", author: { accountId: ME }, created: "2025-02-05T14:00:00.000+0100" }],
    }),
    ...worklogEvents(ctx, {
      worklogs: [
        {
          id: "77",
          author: { accountId: ME },
          started: "2025-02-06T09:00:00.000+0100",
          created: "2025-02-06T18:00:00.000+0100",
          timeSpentSeconds: 7200,
        },
      ],
    }),
  ];
  const pages = parseCqlResults(
    {
      _links: { base: `${SITE}/wiki` },
      results: [{ content: { id: "3001", type: "page", title: "API style guide", space: { key: "ENG" }, _links: { webui: "/spaces/ENG/pages/3001" } } }],
    },
    SITE,
  );
  const page = pages[0];
  if (!page) throw new Error("fixture page did not parse");
  events.push(
    ...pageVersionEvents(
      page,
      {
        results: [
          { number: 4, authorId: ME, createdAt: "2025-02-07T15:20:00.000Z" },
          { number: 3, authorId: ME, createdAt: "2025-01-30T15:20:00.000Z" },
        ],
      },
      ME,
      from,
      to,
    ),
  );
  return toLines(events, TZ);
}

describe("evidence engine", () => {
  it("turns a move, a comment, a worklog and a page edit into four linked lines", () => {
    const lines = gatherFixture();
    expect(lines).toHaveLength(4);
    expect(lines.map((line) => line.text)).toEqual([
      "Moved AV-12 Checkout form validation from In Progress to Done",
      "Commented on AV-12 Checkout form validation",
      "Worked on AV-12 Checkout form validation",
      'Edited page "API style guide" in ENG',
    ]);
    for (const line of lines) {
      expect(line.evidence[0]?.url).toMatch(/^https:\/\/example\.atlassian\.net\//);
      expect(line.kind).toBe("evidence");
    }
    expect(lines[2]?.hoursSeconds).toBe(7200);
    expect(lines.filter((line) => line.hoursSeconds !== null)).toHaveLength(1);
    expect(lines[0]?.evidence[0]?.title).toBe("AV-12 moved In Progress to Done");
  });

  it("only takes events authored by the trainee inside the week", () => {
    const lines = gatherFixture();
    expect(lines.some((line) => line.text.includes("Reopened"))).toBe(false);
    expect(lines.some((line) => line.text.startsWith("Created AV-12"))).toBe(false);
  });

  it("places events on the trainee's local day, not the site's", () => {
    const lateNightUtc = "2025-02-04T23:30:00.000Z";
    expect(zonedDate(lateNightUtc, "UTC")).toBe("2025-02-04");
    expect(zonedDate(lateNightUtc, "Africa/Lagos")).toBe("2025-02-05");
    expect(zonedDate(lateNightUtc, "America/Los_Angeles")).toBe("2025-02-04");
    const berlin = weekRangeUtc("2025-03-31", "Europe/Berlin");
    expect(berlin.from).toBe("2025-03-30T22:00:00.000Z");
    const event = eventFixture({ id: "e-late", kind: "comment", at: lateNightUtc });
    expect(toLines([event], "Africa/Lagos")[0]?.date).toBe("2025-02-05");
    expect(toLines([event], "America/Los_Angeles")[0]?.date).toBe("2025-02-04");
  });

  it("refresh adds only new events and keeps edits", () => {
    const first = gatherFixture();
    const edited = first.map((line, index) =>
      index === 0 ? { ...line, text: "Finished checkout validation", originalText: line.text, kind: "reworded" as const, edited: true } : line,
    );
    const fresh = eventFixture({ id: "jira:AV-13:comment:1", kind: "comment", at: "2025-02-07T09:00:00.000Z", objectKey: "AV-13" });
    const allEvents = first.flatMap((line) =>
      line.evidence.map((ref) => eventFixture({ id: ref.id, kind: "comment", at: ref.at })),
    );
    const again = reconcile(edited, [...allEvents, fresh], new Set(), TZ);
    expect(again.added).toBe(1);
    expect(again.lines).toHaveLength(5);
    expect(again.lines.find((line) => line.id === first[0]?.id)?.text).toBe("Finished checkout validation");
    const twice = reconcile(again.lines, [...allEvents, fresh], new Set(), TZ);
    expect(twice.added).toBe(0);
    expect(twice.lines).toHaveLength(5);
  });

  it("flags lines whose event vanished", () => {
    const lines = gatherFixture();
    const result = reconcile(lines, [], new Set(), TZ);
    expect(result.vanished).toBe(4);
    expect(result.lines.every((line) => line.vanished)).toBe(true);
  });

  it("drops excluded projects before any line is made", () => {
    const secret = eventFixture({
      id: "jira:HR-4:comment:1",
      kind: "comment",
      at: "2025-02-04T09:00:00.000Z",
      objectKey: "HR-4",
      objectTitle: "Salary review for Bola",
      container: "HR",
    });
    const normal = eventFixture({ id: "jira:AV-12:comment:2", kind: "comment", at: "2025-02-04T10:00:00.000Z" });
    const exclusions = { ...emptyExclusions(ME), projects: ["HR"] };
    const { included, excluded } = applyExclusions([secret, normal], exclusions);
    expect(excluded.map((entry) => entry.by)).toEqual(["project"]);
    const lines = toLines(included, TZ);
    expect(JSON.stringify(lines)).not.toContain("Salary review");
    const reconciled = reconcile(toLines([secret, normal], TZ), included, new Set([secret.id]), TZ);
    expect(JSON.stringify(reconciled.lines)).not.toContain("Salary review");
  });

  it("merges lines and keeps the evidence of both", () => {
    const lines = gatherFixture();
    const [a, b] = lines;
    if (!a || !b) throw new Error("expected lines");
    const sameDay = [a, { ...b, date: a.date }];
    const merged = mergeLines(sameDay, [a.id, b.id]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.evidence).toHaveLength(2);
    expect(merged[0]?.eventIds).toHaveLength(2);
  });

  it("keeps a day with no evidence blank, with its reason", () => {
    const lines = gatherFixture();
    const days = computeDays("2025-02-03", placementFixture(), {}, lines, {});
    const monday = days.find((day) => day.date === "2025-02-03");
    expect(monday?.type).toBe("blank");
    expect(monday?.blankReason).toBe(
      "No recorded activity on Monday 3 February. Add what you did, or mark the day as leave, holiday or school.",
    );
    const excludedOnly = computeDays("2025-02-03", placementFixture(), {}, lines, { "2025-02-03": 2 });
    expect(excludedOnly[0]?.blankReason).toBe("Everything recorded on this day is on your excluded list.");
    const withLeave = computeDays("2025-02-03", placementFixture(), { "2025-02-03": "leave" }, lines, {});
    expect(withLeave[0]?.type).toBe("leave");
    const holiday = computeDays(
      "2025-02-03",
      placementFixture({ holidays: [{ date: "2025-02-03", name: "Holiday" }] }),
      {},
      lines,
      {},
    );
    expect(holiday[0]?.type).toBe("holiday");
    expect(days).toHaveLength(5);
  });
});

describe("sourceObjectOf", () => {
  it("reads the Jira issue key and the Confluence page id from an event id", () => {
    expect([
      sourceObjectOf({ id: "jira:MOBL-58:comment:10031" }),
      sourceObjectOf({ id: "confluence:3440641:edited:2" }),
      sourceObjectOf({ id: "graph:x:y:z" }),
      sourceObjectOf({ id: "manual" }),
    ]).toEqual([{ source: "jira", key: "MOBL-58" }, { source: "confluence", key: "3440641" }, null, null]);
  });
});
