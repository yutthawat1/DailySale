import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { getBangkokToday, isValidDateStr } from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const saleDate = searchParams.get("date") ?? getBangkokToday();

    if (!isValidDateStr(saleDate)) {
      throw new AppError("รูปแบบวันที่ไม่ถูกต้อง", 400);
    }

    const repo = getRepo();
    await repo.deleteCustomRowForDate(id, saleDate);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
