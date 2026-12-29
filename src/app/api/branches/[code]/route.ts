import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { getRepo } from "@/lib/db";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    await requireRole(["admin"]);
    const { code } = await context.params;
    const repo = getRepo();
    await repo.deleteBranch(decodeURIComponent(code));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
