import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import {
  ALL_POSITIONS,
  isGmailAddress,
  positionToRole,
} from "@/lib/constants";
import { AppError, getRepo } from "@/lib/db";
import type { UserPosition } from "@/lib/types";

export async function GET() {
  try {
    await requireRole(["admin"]);
    const repo = getRepo();
    const [users, branches] = await Promise.all([
      repo.listUsers(),
      repo.listBranches(),
    ]);
    return NextResponse.json({ users, branches });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requireRole(["admin"]);
    const body = (await request.json()) as {
      full_name?: string;
      email?: string;
      password?: string;
      position?: string;
      branch_code?: string | null;
    };

    const full_name = (body.full_name ?? "").trim();
    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    const position = (body.position ?? "") as UserPosition;
    const branch_code = body.branch_code ? body.branch_code.trim() : null;

    if (!full_name) throw new AppError("กรุณากรอกชื่อ-นามสกุลจริง", 400);
    if (!isGmailAddress(email)) {
      throw new AppError("กรุณากรอกอีเมลเป็น @gmail.com เท่านั้น", 400);
    }
    if (password.length < 6) {
      throw new AppError("รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร", 400);
    }
    if (!ALL_POSITIONS.includes(position)) {
      throw new AppError("ตำแหน่งไม่ถูกต้อง", 400);
    }

    const repo = getRepo();
    const user = await repo.createUser({
      full_name,
      email,
      password,
      position,
      role: positionToRole(position),
      branch_code,
    });
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
