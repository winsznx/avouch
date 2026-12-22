import { beforeEach, describe, expect, it, vi } from "vitest";

import { getWeekLines } from "../src/actions/index";
import { loadPractice, removePractice, integrityDrill, startPlacement } from "../src/resolvers/placement";
import { getReviewWeek, signWeek } from "../src/resolvers/review";
import { verifyCode } from "../src/resolvers/verify";
import { buildWeek, saveExclusions, submitWeek } from "../src/resolvers/week";
import type { EvidenceEvent } from "../src/core/types";

const memory = vi.hoisted(() => {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  const table = (name: string): Map<string, Record<string, unknown>> => {
    let found = tables.get(name);
    if (!found) {
      found = new Map();
      tables.set(name, found);
    }
    return found;
  };
  return { tables, table };
});

const fakes = vi.hoisted(() => ({ jiraEvents: [] as EvidenceEvent[], hiddenIssues: new Set<string>() }));

vi.mock("@forge/kvs", () => {
  const entity = (name: string): unknown => ({
    get: async (key: string) => memory.table(name).get(key),
    set: async (key: string, value: Record<string, unknown>, options?: { keyPolicy?: string }) => {
      if (options?.keyPolicy === "FAIL_IF_EXISTS" && memory.table(name).has(key)) throw new Error("exists");
      memory.table(name).set(key, structuredClone(value));
    },
    delete: async (key: string) => {
      memory.table(name).delete(key);
    },
    query: () => ({
      index: (index: string) => {
        let wanted: unknown;
        const builder = {
          where: (condition: { value: unknown }) => {
            wanted = condition.value;
            return builder;
          },
          limit: () => builder,
          cursor: () => builder,
          getMany: async () => ({
            results: [...memory.table(name).entries()]
              .filter(([, value]) => value[index] === wanted)
              .map(([key, value]) => ({ key, value: structuredClone(value) })),
          }),
        };
        return builder;
      },
    }),
  });
  return { kvs: { entity }, WhereConditions: { equalTo: (value: unknown) => ({ value }) } };
});

vi.mock("@forge/api", () => ({
  NeedsAuthenticationError: class NeedsAuthenticationError extends Error {},
  isForgePlatformError: () => false,
  default: { asUser: () => ({}), asApp: () => ({}) },
  route: () => ({ value: "" }),
  webTrigger: { getUrl: async () => "https://verify.example/x1/abc" },
}));

vi.mock("../src/integrations/jira", () => ({
  SourceError: class SourceError extends Error {},
  gatherJira: async () => fakes.jiraEvents,
  userCanOpenIssue: async (key: string) => !fakes.hiddenIssues.has(key),
  mapLimited: async <T, R>(items: T[], _limit: number, task: (item: T) => Promise<R>) => Promise.all(items.map(task)),
  siteBaseUrl: async () => "https://example.atlassian.net",
  myself: async () => ({ accountId: "acc-trainee", displayName: "Ada Trainee", timeZone: "Africa/Lagos" }),
  displayNameOf: async (id: string) => (id === "acc-super" ? "Ngozi Supervisor" : "Ada Trainee"),
  isSiteAdmin: async () => false,
  createIssueAsApp: async () => "AV-100",
  assignAsApp: async () => undefined,
  commentAsApp: async () => undefined,
  moveToDoneAsApp: async () => true,
  attachPdfAsApp: async () => undefined,
  createPracticeIssuesAsUser: async () => ({ keys: [] }),
  deleteLabelledIssuesAsUser: async () => 0,
  searchUsers: async () => [],
  listProjects: async () => [],
}));

vi.mock("../src/integrations/confluence", () => ({
  gatherConfluence: async () => [],
  userCanOpenPage: async () => true,
  confluenceAvailable: async () => false,
  listSpaces: async () => [],
  createPageAsApp: async () => "page-1",
  updatePageAsApp: async () => undefined,
}));

vi.mock("../src/integrations/graph", () => ({ teamMates: async () => null }));


function thisMonday(): string {
  const now = new Date();
  now.setUTCDate(now.getUTCDate() - ((now.getUTCDay() + 6) % 7));
  return now.toISOString().slice(0, 10);
}

function lagosTime(date: string, hour: number): string {
  return `${date}T${String(hour - 1).padStart(2, "0")}:00:00.000Z`;
}

const TRAINEE = { accountId: "acc-trainee", siteUrl: "https://example.atlassian.net" };
const SUPERVISOR = { accountId: "acc-super", siteUrl: "https://example.atlassian.net" };

function jiraEvent(id: string, key: string, title: string, at: string): EvidenceEvent {
  return {
    id,
    source: "jira",
    kind: "comment",
    at,
    recordedAt: null,
    objectKey: key,
    objectTitle: title,
    container: key.split("-")[0] ?? "",
    url: `https://example.atlassian.net/browse/${key}`,
    authorAccountId: "acc-trainee",
    fromStatus: null,
    toStatus: null,
    seconds: null,
    version: null,
  };
}

function storageText(): string {
  return JSON.stringify([...memory.tables.entries()].map(([name, rows]) => [name, [...rows.entries()]]));
}

beforeEach(() => {
  memory.tables.clear();
  fakes.hiddenIssues.clear();
  const date = thisMonday();
  fakes.jiraEvents = [
    jiraEvent("jira:HR-4:comment:1", "HR-4", "Salary review for Bola", lagosTime(date, 10)),
    jiraEvent("jira:AV-12:comment:2", "AV-12", "Checkout form validation", lagosTime(date, 11)),
  ];
});

async function startRealPlacement(): Promise<string> {
  const placement = await startPlacement(TRAINEE, {
    traineeAccountId: null,
    supervisorAccountId: "acc-super",
    coordinatorAccountId: null,
    templateId: "siwes",
    startDate: thisMonday(),
    endDate: new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10),
    workingDays: [1, 2, 3, 4, 5],
    timeZone: "Africa/Lagos",
    jiraProjectKey: "AV",
    confluenceSpaceKey: null,
    department: "Engineering",
    trainingYear: "2026",
  });
  return placement.id;
}

describe("resolvers end to end on in-memory storage", () => {
  it("refuses a trainee as their own supervisor", async () => {
    await expect(
      startPlacement(TRAINEE, {
        traineeAccountId: null,
        supervisorAccountId: "acc-trainee",
        coordinatorAccountId: null,
        templateId: "siwes",
        startDate: "2026-01-05",
        endDate: "2026-03-27",
        workingDays: [1, 2, 3, 4, 5],
        timeZone: "Africa/Lagos",
        jiraProjectKey: null,
        confluenceSpaceKey: null,
        department: "",
        trainingYear: "",
      }),
    ).rejects.toThrow("A trainee can't sign their own weeks. Pick another supervisor.");
  });

  it("keeps an excluded project out of storage, the agent and the supervisor view", async () => {
    // #given a trainee who excluded the HR project
    const placementId = await startRealPlacement();
    await saveExclusions(TRAINEE, ["HR"], [], []);
    // #when the week is built, submitted and opened by the supervisor
    const { weekId } = await buildWeek(TRAINEE, placementId, 1);
    const agent = await getWeekLines({}, { principal: { accountId: "acc-trainee" } });
    await submitWeek(TRAINEE, weekId);
    const review = await getReviewWeek(SUPERVISOR, weekId);
    // #then the excluded title appears nowhere
    const weekRow = memory.table("week").get(weekId);
    expect(JSON.stringify(weekRow)).toContain("Checkout form validation");
    expect(storageText()).not.toContain("Salary review");
    expect(JSON.stringify(agent)).not.toContain("Salary review");
    expect(JSON.stringify(review)).not.toContain("Salary review");
  });

  it("signs a submitted week and verifies it by code", async () => {
    const placementId = await startRealPlacement();
    const { weekId } = await buildWeek(TRAINEE, placementId, 1);
    await submitWeek(TRAINEE, weekId);
    await expect(signWeek(TRAINEE, weekId, "")).rejects.toThrow("You can't sign your own week.");
    const signed = await signWeek(SUPERVISOR, weekId, "Good week.");
    expect(signed.code).toMatch(/^AV-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    const result = await verifyCode(signed.code, "test");
    expect(result.verdict).toBe("match");
    expect(result.chainIntact).toBe(true);
    expect(JSON.stringify(result)).not.toContain("Checkout form validation");
    await expect(signWeek(SUPERVISOR, weekId, "")).rejects.toThrow(/Already signed by Ngozi Supervisor/);
  });

  it("tells a supervisor which evidence they can't open in Jira", async () => {
    // #given a submitted week whose AV project the supervisor can't browse
    const placementId = await startRealPlacement();
    const { weekId } = await buildWeek(TRAINEE, placementId, 1);
    await submitWeek(TRAINEE, weekId);
    fakes.hiddenIssues.add("AV-12");
    // #when the supervisor opens the week
    const review = await getReviewWeek(SUPERVISOR, weekId);
    // #then the AV-12 evidence is marked out of reach and still keeps its stored title
    const refs = review.week.lines.flatMap((line) => line.evidence);
    expect({
      outOfReach: review.outOfReach,
      titles: refs.filter((ref) => review.outOfReach.includes(ref.id)).map((ref) => ref.title),
    }).toEqual({ outOfReach: ["jira:AV-12:comment:2"], titles: ["AV-12 commented"] });
  });

  it("doesn't check access for the trainee's own view", async () => {
    // #given the same week with AV-12 hidden
    const placementId = await startRealPlacement();
    const { weekId } = await buildWeek(TRAINEE, placementId, 1);
    await submitWeek(TRAINEE, weekId);
    fakes.hiddenIssues.add("AV-12");
    // #when the trainee opens it
    const review = await getReviewWeek(TRAINEE, weekId);
    // #then nothing is marked
    expect(review.outOfReach).toEqual([]);
  });

  it("keeps a supervisor out of an unsubmitted draft", async () => {
    const placementId = await startRealPlacement();
    const { weekId } = await buildWeek(TRAINEE, placementId, 1);
    await expect(getReviewWeek(SUPERVISOR, weekId)).rejects.toThrow("This week is still with the trainee.");
  });

  it("loads the practice term, fails verification after the drill, and removes every practice row", async () => {
    const { placementId, weekId } = await loadPractice(TRAINEE);
    const week = memory.table("week").get(weekId);
    const code = (week?.doc as { code: string }).code;
    expect((await verifyCode(code, "t")).verdict).toBe("match");
    await integrityDrill(TRAINEE, placementId, false);
    expect((await verifyCode(code, "t")).verdict).toBe("mismatch");
    await integrityDrill(TRAINEE, placementId, true);
    expect((await verifyCode(code, "t")).verdict).toBe("match");
    const again = await loadPractice(TRAINEE);
    expect(again.weekId).toBe(weekId);
    await removePractice(TRAINEE, false);
    expect(storageText()).not.toContain('"practice":true');
  });
});
