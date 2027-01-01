import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-error";
import { AppError, getRepo } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      access_token?: string;
      token_hash?: string;
      code?: string;
      email?: string;
      otp?: string;
      demo_token?: string;
      new_password?: string;
    };

    const new_password =
      typeof body.new_password === "string" ? body.new_password : "";
    if (new_password.length < 6) {
      throw new AppError("รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร", 400);
    }

    const result = await getRepo().completePasswordReset({
      access_token: body.access_token?.trim() || undefined,
      token_hash: body.token_hash?.trim() || undefined,
      code: body.code?.trim() || undefined,
      email: body.email?.trim() || undefined,
      otp: body.otp?.trim() || undefined,
      demo_token: body.demo_token?.trim() || undefined,
      new_password,
    });

    return NextResponse.json({
      ok: true,
      email: result.email,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
