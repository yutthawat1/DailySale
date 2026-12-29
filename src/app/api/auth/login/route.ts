import { NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { AppError, getRepo } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };
    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";

    if (!email || !password) {
      throw new AppError("กรุณากรอก Gmail และรหัสผ่าน", 400);
    }

    const repo = getRepo();
    const user = await repo.verifyPassword(email, password);
    if (!user) {
      throw new AppError("Gmail หรือรหัสผ่านไม่ถูกต้อง", 401);
    }
    if (user.is_banned) {
      throw new AppError("บัญชีของคุณถูกระงับการใช้งาน (แบน) กรุณาติดต่อ Admin", 403);
    }

    await setSessionCookie(user);
    return NextResponse.json({ user });
  } catch (err) {
    return handleApiError(err);
  }
}
