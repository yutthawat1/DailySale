import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { getBangkokToday, isValidDateStr } from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";
import { isGoogleSheetsConfigured, syncSheetToGoogle } from "@/lib/google-sheets";

export async function POST(request: Request) {
  try {
    const user = await requireRole(["admin", "fc"]);
    const body = (await request.json().catch(() => ({}))) as { date?: string };
    const date = (body.date ?? getBangkokToday()).trim();

    if (!isValidDateStr(date)) {
      throw new AppError("รูปแบบวันที่ไม่ถูกต้อง", 400);
    }

    if (!isGoogleSheetsConfigured()) {
      throw new AppError(
        "ยังไม่ได้ตั้งค่า Google Sheets API ในไฟล์ .env.local (สามารถใช้งานปุ่มคัดลอกวางใน Google Sheets หรือดาวน์โหลด .xlsx / .csv ได้ทันที)",
        400
      );
    }

    const repo = getRepo();
    const payload = await repo.getSheetData(date, user);
    const result = await syncSheetToGoogle(payload);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
