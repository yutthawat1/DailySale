import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-error";
import { isGmailAddress } from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { email?: string };
    const email = (body.email ?? "").trim().toLowerCase();

    if (!isGmailAddress(email)) {
      throw new AppError("กรุณากรอกอีเมลเป็น @gmail.com เท่านั้น", 400);
    }

    const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
    let origin = envUrl || "";
    if (!origin) {
      const forwardedProto = request.headers.get("x-forwarded-proto");
      const forwardedHost = request.headers.get("x-forwarded-host");
      if (forwardedProto && forwardedHost) {
        origin = `${forwardedProto}://${forwardedHost}`;
      } else {
        origin = new URL(request.url).origin;
      }
    }

    const result = await getRepo().requestPasswordReset(
      email,
      `${origin}/reset-password`
    );

    return NextResponse.json({
      ok: true,
      mode: result.mode,
      demoResetUrl: result.demoResetUrl,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
