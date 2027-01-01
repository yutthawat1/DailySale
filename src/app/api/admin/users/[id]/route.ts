import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import {
  ALL_POSITIONS,
  MG_ASSIGNABLE_POSITIONS,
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
    const actor = await requireRole(["admin", "fc", "mg"]);
    const { id } = await context.params;
    const body = (await request.json()) as {
      full_name?: string;
      email?: string;
      password?: string;
      position?: string;
      branch_code?: string | null;
      is_banned?: boolean;
    };

    if (id === actor.id && body.is_banned === true) {
      throw new AppError("ไม่สามารถระงับ (แบน) บัญชีของตนเองได้", 400);
    }

    const repo = getRepo();
    if (actor.role === "fc") {
      const target = await repo.findUserById(id);
      if (!target) {
        throw new AppError("ไม่พบผู้ใช้งานนี้", 404);
      }
      if (target.role !== "mg") {
        throw new AppError(
          "สิทธิ์ FC สามารถจัดการได้เฉพาะผู้ใช้ระดับ MG (ผู้จัดการร้าน) เท่านั้น",
          403
        );
      }
      if (
        body.full_name !== undefined ||
        body.email !== undefined ||
        body.password !== undefined ||
        body.position !== undefined ||
        body.branch_code !== undefined
      ) {
        throw new AppError(
          "สิทธิ์ FC สามารถใช้งานได้เฉพาะระบบแบน/ปลดแบนเท่านั้น",
          403
        );
      }
      if (typeof body.is_banned !== "boolean") {
        throw new AppError("กรุณาระบุสถานะการแบน", 400);
      }
      const user = await repo.updateUser(id, { is_banned: body.is_banned });
      return NextResponse.json({ user });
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

    let effectiveBranchCode = body.branch_code;
    if (actor.role === "mg") {
      const target = await repo.findUserById(id);
      if (!target) {
        throw new AppError("ไม่พบผู้ใช้งานนี้", 404);
      }
      if (!actor.branch_code || target.branch_code !== actor.branch_code) {
        throw new AppError(
          "สิทธิ์ MG สามารถจัดการได้เฉพาะผู้ใช้งานในสาขาของตนเองเท่านั้น",
          403
        );
      }
      if (target.role === "admin" || target.role === "fc") {
        throw new AppError(
          "สิทธิ์ MG ไม่สามารถแก้ไขหรือแบนบัญชีระดับ Admin หรือ FC ได้",
          403
        );
      }
      if (position && !MG_ASSIGNABLE_POSITIONS.includes(position)) {
        throw new AppError("สิทธิ์ MG ไม่สามารถกำหนดตำแหน่ง Admin หรือ FC ได้", 403);
      }
      if (id === actor.id && position && position !== "ผู้จัดการร้าน") {
        throw new AppError("ไม่สามารถเปลี่ยนตำแหน่งเพื่อลดสิทธิ์ของตนเองได้", 400);
      }
      if (
        body.branch_code !== undefined &&
        (body.branch_code ?? "").trim() !== actor.branch_code
      ) {
        throw new AppError("สิทธิ์ MG ไม่สามารถย้ายผู้ใช้ข้ามสาขาได้", 403);
      }
      effectiveBranchCode =
        body.branch_code !== undefined ? actor.branch_code : undefined;
    }

    const user = await repo.updateUser(id, {
      full_name: body.full_name,
      email: body.email,
      password: body.password,
      position,
      role: position ? positionToRole(position) : undefined,
      branch_code: effectiveBranchCode,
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
