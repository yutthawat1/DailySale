import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { AppError, getRepo } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = (await request.json()) as {
      current_password?: string;
      new_password?: string;
    };

    const current_password =
      typeof body.current_password === "string" ? body.current_password : "";
    const new_password =
      typeof body.new_password === "string" ? body.new_password : "";

    if (!current_password) {
      throw new AppError("กรุณากรอกรหัสผ่านปัจจุบัน", 400);
    }
    if (new_password.length < 6) {
      throw new AppError("รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร", 400);
    }
    if (new_password === current_password) {
      throw new AppError("รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านปัจจุบัน", 400);
    }

    const repo = getRepo();
    const verified = await repo.verifyPassword(user.email, current_password);
    if (!verified) {
      throw new AppError("รหัสผ่านปัจจุบันไม่ถูกต้อง", 400);
    }

    await repo.updateUser(user.id, { password: new_password });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
