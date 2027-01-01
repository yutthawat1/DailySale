import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { EDITABLE_SHIFTS, isValidDateStr } from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";
import type { EditableShiftType, EntryInput } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = (await request.json()) as {
      sale_date?: string;
      branch_code?: string;
      shift?: string;
      entries?: EntryInput[];
    };

    const sale_date = (body.sale_date ?? "").trim();
    const requestedBranch = (body.branch_code ?? "").trim();
    const shift = (body.shift ?? "") as EditableShiftType;
    const entries = Array.isArray(body.entries) ? body.entries : [];

    if (!isValidDateStr(sale_date)) {
      throw new AppError("รูปแบบวันที่ไม่ถูกต้อง", 400);
    }
    if (!EDITABLE_SHIFTS.includes(shift)) {
      throw new AppError("กรุณาเลือกผลัด เช้า บ่าย หรือ ดึก", 400);
    }

    const isBranchLocked = user.role === "user" || user.role === "mg";
    const branch_code = isBranchLocked
      ? user.branch_code ?? ""
      : requestedBranch;
    if (!branch_code) {
      throw new AppError("กรุณาระบุเลขสาขา", 400);
    }
    if (isBranchLocked && requestedBranch && requestedBranch !== user.branch_code) {
      throw new AppError("สามารถบันทึกยอดขายได้เฉพาะสาขาของตนเองเท่านั้น", 403);
    }

    const repo = getRepo();
    const result = await repo.submitShift({
      sale_date,
      branch_code,
      shift,
      entries,
      user,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
