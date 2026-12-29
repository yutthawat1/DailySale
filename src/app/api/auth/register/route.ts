import { NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import {
  isGmailAddress,
  positionToRole,
} from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";
import type { SignupPosition } from "@/lib/types";

const ALLOWED_SIGNUP_POSITIONS: SignupPosition[] = [
  "FC",
  "ผู้จัดการร้าน",
  "ผู้ช่วยผู้จัดการร้าน",
  "พนักงานธรรมดา",
];

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      full_name?: string;
      email?: string;
      password?: string;
      position?: string;
      branch_code?: string;
    };

    const full_name = (body.full_name ?? "").trim();
    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    const position = (body.position ?? "") as SignupPosition;
    const branch_code = (body.branch_code ?? "").trim();

    if (!full_name) {
      throw new AppError("กรุณากรอกชื่อ-นามสกุลจริง", 400);
    }
    if (!isGmailAddress(email)) {
      throw new AppError("กรุณากรอกอีเมลเป็น @gmail.com เท่านั้น", 400);
    }
    if (password.length < 6) {
      throw new AppError("รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร", 400);
    }
    if (!ALLOWED_SIGNUP_POSITIONS.includes(position)) {
      throw new AppError("ตำแหน่งที่เลือกไม่ถูกต้อง", 400);
    }
    if (position !== "FC" && !branch_code) {
      throw new AppError("กรุณาระบุเลขสาขาของท่าน", 400);
    }

    const repo = getRepo();
    if (position === "FC") {
      const exists = await repo.hasAnyFC();
      if (exists) {
        throw new AppError(
          "มีผู้สมัครตำแหน่ง FC แล้ว (สมัครเองได้เพียง 1 คน หากต้องการเพิ่ม FC กรุณาติดต่อ Admin)",
          409
        );
      }
    }

    const user = await repo.createUser({
      full_name,
      email,
      password,
      position,
      role: positionToRole(position),
      branch_code: branch_code || null,
    });

    await setSessionCookie(user);
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
