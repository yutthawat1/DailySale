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
import { jsonWithEtag } from "@/lib/http-cache";
import type { UserPosition } from "@/lib/types";

export async function GET(request: Request) {
  try {
    const actor = await requireRole(["admin", "fc", "mg"]);
    const repo = getRepo();
    const [allUsers, allBranches] = await Promise.all([
      repo.listUsers(),
      repo.listBranches(),
    ]);
    if (actor.role === "fc") {
      const users = allUsers.filter((u) => u.role === "mg");
      return jsonWithEtag(request, { users, branches: [] });
    }
    if (actor.role === "mg") {
      const users = allUsers.filter(
        (u) =>
          Boolean(actor.branch_code) &&
          u.branch_code === actor.branch_code &&
          u.role !== "admin" &&
          u.role !== "fc"
      );
      const branches = allBranches.filter(
        (b) => b.branch_code === actor.branch_code
      );
      return jsonWithEtag(request, { users, branches });
    }
    return jsonWithEtag(request, { users: allUsers, branches: allBranches });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireRole(["admin", "mg"]);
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

    let effectiveBranchCode = branch_code;
    if (actor.role === "mg") {
      if (!actor.branch_code) {
        throw new AppError("บัญชี MG ของคุณยังไม่ได้ผูกสาขา", 400);
      }
      if (!MG_ASSIGNABLE_POSITIONS.includes(position)) {
        throw new AppError("สิทธิ์ MG ไม่สามารถเพิ่มบัญชีระดับ Admin หรือ FC ได้", 403);
      }
      if (branch_code && branch_code !== actor.branch_code) {
        throw new AppError(
          "สิทธิ์ MG สามารถเพิ่มผู้ใช้ได้เฉพาะสาขาของตนเองเท่านั้น",
          403
        );
      }
      effectiveBranchCode = actor.branch_code;
    }

    const repo = getRepo();
    const user = await repo.createUser({
      full_name,
      email,
      password,
      position,
      role: positionToRole(position),
      branch_code: effectiveBranchCode,
    });
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
