import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { ALL_SHIFTS, getBangkokToday, isValidDateStr } from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";
import { jsonWithEtag } from "@/lib/http-cache";
import type { ShiftType } from "@/lib/types";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date") ?? getBangkokToday();
    const daysParam = Number(
      searchParams.get("days") ??
        (user.role === "user" || user.role === "mg" ? "7" : "30")
    );
    const rowId = searchParams.get("rowId") ?? "fixed_sales";
    const shiftMetricRowId = searchParams.get("shiftMetricRowId") ?? "fixed_sales";
    const shiftParam = (searchParams.get("shift") ?? "total") as ShiftType;

    if (!isValidDateStr(dateParam)) {
      throw new AppError("รูปแบบวันที่ไม่ถูกต้อง", 400);
    }
    const shift: ShiftType = ALL_SHIFTS.includes(shiftParam)
      ? shiftParam
      : "total";
    const days = Number.isFinite(daysParam) && daysParam > 0 ? Math.floor(daysParam) : 7;

    const repo = getRepo();
    const payload = await repo.getChartsData({
      date: dateParam,
      days,
      rowId,
      shift,
      shiftMetricRowId,
      viewer: user,
    });
    return jsonWithEtag(request, payload);
  } catch (err) {
    return handleApiError(err);
  }
}
