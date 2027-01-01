import { handleSchedule } from "@vercel/schedules";
import { DEFAULT_RETENTION_DAYS, MIN_RETENTION_DAYS } from "@/lib/constants";
import { getRepo } from "@/lib/db";

export const dynamic = "force-dynamic";

function resolveRetentionDays(): number {
  const raw = Number(process.env.DATA_RETENTION_DAYS);
  if (Number.isInteger(raw) && raw >= MIN_RETENTION_DAYS) {
    return raw;
  }
  return DEFAULT_RETENTION_DAYS;
}

export const POST = handleSchedule(async (metadata) => {
  const retentionDays = resolveRetentionDays();
  const repo = getRepo();
  const result = await repo.cleanupOldSalesData(retentionDays);
  console.log("[retention-cleanup]", {
    executionId: metadata.executionId,
    scheduledAt: metadata.scheduledAt.toISOString(),
    retentionDays: result.retentionDays,
    cutoffDate: result.cutoffDate,
    deleted: result.deleted,
  });
});
