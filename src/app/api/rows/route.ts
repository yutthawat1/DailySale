import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { getBangkokToday, isValidDateStr } from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = (await request.json()) as {
      name?: string;
      sale_date?: string;
      carry_over?: boolean;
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

    const repo = getRepo();
    const row = await repo.createCustomRow({
      name,
      sale_date,
      carry_over,
      created_by: user.id,
    });
    return NextResponse.json({ row }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
