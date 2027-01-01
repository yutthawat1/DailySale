import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { getBangkokToday, isValidDateStr } from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";
import { jsonWithEtag } from "@/lib/http-cache";

export async function GET(request: NextRequest) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date") ?? getBangkokToday();
    const branchFilter = searchParams.get("branch");

    if (!isValidDateStr(dateParam)) {
      throw new AppError("รูปแบบวันที่ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)", 400);
    }

    const repo = getRepo();
    const payload = await repo.getDailySales(dateParam, user, branchFilter);
    return jsonWithEtag(request, payload);
  } catch (err) {
    return handleApiError(err);
  }
}
