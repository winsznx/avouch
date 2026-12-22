import { checkChain, verdictFor } from "../core/chain";
import { weekCount } from "../core/dates";
import { normaliseCode } from "../core/hash";
import type { VerifyResult } from "../shared/api";
import * as store from "../storage/repos";
import { nowIso, weeksOf } from "./context";

const LIMIT_PER_MINUTE = 30;

function unknownResult(verdict: VerifyResult["verdict"]): VerifyResult {
  return {
    verdict,
    traineeName: null,
    weekIndex: null,
    weekStart: null,
    weekEnd: null,
    signerName: null,
    signerRole: null,
    signedAt: null,
    version: null,
    fingerprint: null,
    chainPosition: null,
    chainLength: null,
    chainIntact: null,
    practice: false,
  };
}

async function allowCheck(bucket: string): Promise<boolean> {
  const now = nowIso();
  const minute = now.slice(0, 16);
  const key = `verify:${bucket}`.slice(0, 100);
  const current = await store.rates.get(key);
  if (!current || current.windowStart !== minute) {
    await store.rates.put(key, { count: 1, windowStart: minute });
    return true;
  }
  if (current.count >= LIMIT_PER_MINUTE) return false;
  await store.rates.put(key, { count: current.count + 1, windowStart: minute });
  return true;
}

export async function verifyCode(rawCode: unknown, bucket: string): Promise<VerifyResult> {
  if (!(await allowCheck(bucket))) return unknownResult("rateLimited");
  const code = typeof rawCode === "string" ? normaliseCode(rawCode) : null;
  if (!code) return unknownResult("unknown");
  const index = await store.codes.get(code);
  if (!index) return unknownResult("unknown");
  const [week, placement] = await Promise.all([store.weeks.get(index.weekId), store.placements.get(index.placementId)]);
  if (!week || !placement) return unknownResult("unknown");
  const weeks = await weeksOf(placement.id);
  const chain = checkChain(weeks, placement.chainHead);
  return {
    verdict: verdictFor(week, weeks),
    traineeName: placement.traineeName,
    weekIndex: week.weekIndex,
    weekStart: week.weekStart,
    weekEnd: week.weekEnd,
    signerName: week.signerName,
    signerRole: placement.practice ? "Workplace supervisor (practice signature)" : "Workplace supervisor",
    signedAt: week.signedAt,
    version: week.version,
    fingerprint: week.fingerprint,
    chainPosition: week.weekIndex,
    chainLength: weekCount(placement.startDate, placement.endDate),
    chainIntact: chain.intact,
    practice: placement.practice,
  };
}
