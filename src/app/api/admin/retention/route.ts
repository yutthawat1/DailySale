import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import {
  ALLOWED_RETENTION_DAYS,
  DEFAULT_RETENTION_DAYS,
} from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";
import { jsonWithEtag } from "@/lib/http-cache";

export const dynamic = "force-dynamic";

function parseAllowedRetentionDays(raw: unknown): number {
  const value =
    raw === null || raw === undefined || raw === ""
      ? DEFAULT_RETENTION_DAYS
      : Number(raw);
  if (
    !ALLOWED_RETENTION_DAYS.includes(
      value as (typeof ALLOWED_RETENTION_DAYS)[number]
    )
  ) {
    throw new AppError(
      "กรุณาเลือกระยะเวลาเก็บข้อมูล 1 ปี (365 วัน) หรือ 2 ปี (730 วัน) เท่านั้น",
      400
    );
  }
  return value;
}

export async function GET(request: Request) {
  try {
    await requireRole(["admin"]);
    const { searchParams } = new URL(request.url);
    const retentionDays = parseAllowedRetentionDays(searchParams.get("days"));
    const repo = getRepo();
    const preview = await repo.getRetentionPreview(retentionDays);
    return jsonWithEtag(request, { preview });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requireRole(["admin"]);
    const body = (await request.json()) as { retentionDays?: unknown };
    const retentionDays = parseAllowedRetentionDays(body.retentionDays);
    const repo = getRepo();
    const result = await repo.cleanupOldSalesData(retentionDays);
    const preview = await repo.getRetentionPreview(retentionDays);
    return NextResponse.json({ result, preview });
  } catch (err) {
    return handleApiError(err);
  }
}
