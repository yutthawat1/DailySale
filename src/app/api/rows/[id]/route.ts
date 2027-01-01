import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import {
  getBangkokToday,
  isValidDateStr,
  resolveCustomRowUnits,
} from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await context.params;
    const body = (await request.json()) as {
      name?: string;
      use_set?: boolean;
      use_baht?: boolean;
      carry_over?: boolean;
    };

    if (body.name !== undefined && !body.name.trim()) {
      throw new AppError("กรุณากรอกชื่อสินค้า", 400);
    }

    let unitSpec: { value_count: 1 | 2; unit1: string; unit2: string | null } | undefined;
    if (body.use_set !== undefined || body.use_baht !== undefined) {
      const resolved = resolveCustomRowUnits({
        use_set: body.use_set,
        use_baht: body.use_baht,
      });
      if (!resolved) {
        throw new AppError("กรุณาเลือกหน่วยอย่างน้อย 1 รูปแบบ (ชุด หรือ บาท)", 400);
      }
      unitSpec = resolved;
    }

    const repo = getRepo();
    const row = await repo.updateCustomRow(id, {
      name: body.name,
      value_count: unitSpec?.value_count,
      unit1: unitSpec?.unit1,
      unit2: unitSpec?.unit2,
      carry_over: body.carry_over,
    });
    return NextResponse.json({ row });
  } catch (err) {
    return handleApiError(err);
  }
}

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
