import { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { getBangkokToday, isValidDateStr } from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";
import { jsonWithEtag } from "@/lib/http-cache";

export async function GET(request: NextRequest) {
  try {
    const user = await requireRole(["admin", "fc", "mg"]);
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date") ?? getBangkokToday();

    if (!isValidDateStr(dateParam)) {
      throw new AppError("รูปแบบวันที่ไม่ถูกต้อง", 400);
    }

    const repo = getRepo();
    const payload = await repo.getSheetData(dateParam, user);
    return jsonWithEtag(request, payload);
  } catch (err) {
    return handleApiError(err);
  }
}
