import { planSweep, runSweep, type SweepJob } from "../core/sweep";
import { commentAsApp } from "../integrations/jira";
import * as store from "../storage/repos";
import { nowIso, weeksOf } from "../resolvers/context";

const markerStore = {
  async claim(marker: string): Promise<boolean> {
    return store.markers.create(marker, { at: nowIso() });
  },
};

async function execute(job: SweepJob): Promise<void> {
  const placement = await store.placements.get(job.placementId);
  if (!placement) return;
  switch (job.kind) {
    case "nudge": {
      if (!placement.placementIssueKey) return;
      await commentAsApp(
        placement.placementIssueKey,
        `Week ${job.weekIndex} is ready to build. It takes a few minutes while the week is fresh.`,
        { accountId: placement.traineeAccountId, name: placement.traineeName },
      );
      return;
    }
    case "remind": {
      const week = await store.weeks.get(job.weekId);
      if (!week?.reviewIssueKey || week.status !== "submitted") return;
      await commentAsApp(week.reviewIssueKey, `Week ${week.weekIndex} for ${placement.traineeName} is waiting for your signature.`, {
        accountId: placement.supervisorAccountId,
        name: placement.supervisorName,
      });
      return;
    }
    case "lock": {
      const week = await store.weeks.get(job.weekId);
      if (week?.status === "signed") await store.weeks.put(week.id, { ...week, status: "locked", updatedAt: nowIso() });
      return;
    }
    case "close": {
      if (!job.weekId) return;
      const week = await store.weeks.get(job.weekId);
      if (week && (week.status === "draft" || week.status === "returned")) {
        await store.weeks.put(week.id, { ...week, status: "closed", updatedAt: nowIso() });
      }
      return;
    }
  }
}

export async function run(): Promise<{ statusCode: number }> {
  const started = Date.now();
  const rows = await store.placements.listBy("kind", "real");
  let ran = 0;
  for (const { doc: placement } of rows) {
    try {
      const weeks = await weeksOf(placement.id);
      const report = await store.reports.get(placement.id);
      const jobs = planSweep({ placement, weeks, reportAttested: report?.status === "attested", now: nowIso() });
      const result = await runSweep(jobs, markerStore, execute);
      ran += result.ran.length;
    } catch (error) {
      console.error(`Sweep failed for ${placement.id}`, error);
    }
  }
  await store.markers.put("last-sweep", { at: nowIso() });
  console.log(`sweep: ${rows.length} placements, ${ran} jobs, ${Date.now() - started}ms`);
  return { statusCode: 200 };
}
