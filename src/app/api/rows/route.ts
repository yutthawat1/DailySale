import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import {
  getBangkokToday,
  isValidDateStr,
  resolveCustomRowUnits,
} from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = (await request.json()) as {
      name?: string;
      sale_date?: string;
      carry_over?: boolean;
      use_set?: boolean;
      use_baht?: boolean;
    };

    const name = (body.name ?? "").trim();
    const sale_date = (body.sale_date ?? getBangkokToday()).trim();
    const carry_over = Boolean(body.carry_over);

    if (!name) {
      throw new AppError("กรุณากรอกชื่อสินค้า", 400);
    }
    if (!isValidDateStr(sale_date)) {
      throw new AppError("รูปแบบวันที่ไม่ถูกต้อง", 400);
    }

    const use_set =
      body.use_set === undefined && body.use_baht === undefined
        ? true
        : Boolean(body.use_set);
    const use_baht =
      body.use_set === undefined && body.use_baht === undefined
        ? false
        : Boolean(body.use_baht);
    const unitSpec = resolveCustomRowUnits({ use_set, use_baht });
    if (!unitSpec) {
      throw new AppError("กรุณาเลือกหน่วยอย่างน้อย 1 รูปแบบ (ชุด หรือ บาท)", 400);
    }

    const repo = getRepo();
    const row = await repo.createCustomRow({
      name,
      sale_date,
      carry_over,
      value_count: unitSpec.value_count,
      unit1: unitSpec.unit1,
      unit2: unitSpec.unit2,
      created_by: user.id,
    });
    return NextResponse.json({ row }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
