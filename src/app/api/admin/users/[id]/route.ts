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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireRole(["admin"]);
    const { id } = await context.params;
    const body = (await request.json()) as {
      full_name?: string;
      email?: string;
      password?: string;
      position?: string;
      branch_code?: string | null;
      is_banned?: boolean;
    };

    if (id === admin.id && body.is_banned === true) {
      throw new AppError("ไม่สามารถระงับ (แบน) บัญชีของตนเองได้", 400);
    }
    if (body.email !== undefined && !isGmailAddress(body.email)) {
      throw new AppError("กรุณากรอกอีเมลเป็น @gmail.com เท่านั้น", 400);
    }
    if (body.password && body.password.length > 0 && body.password.length < 6) {
      throw new AppError("รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร", 400);
    }

    let position: UserPosition | undefined;
    if (body.position !== undefined) {
      if (!ALL_POSITIONS.includes(body.position as UserPosition)) {
        throw new AppError("ตำแหน่งไม่ถูกต้อง", 400);
      }
      position = body.position as UserPosition;
    }

    const repo = getRepo();
    const user = await repo.updateUser(id, {
      full_name: body.full_name,
      email: body.email,
      password: body.password,
      position,
      role: position ? positionToRole(position) : undefined,
      branch_code: body.branch_code,
      is_banned: body.is_banned,
    });
    return NextResponse.json({ user });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireRole(["admin"]);
    const { id } = await context.params;
    if (id === admin.id) {
      throw new AppError("ไม่สามารถลบบัญชีของตนเองได้", 400);
    }
    const repo = getRepo();
    await repo.deleteUser(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
