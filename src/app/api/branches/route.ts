import { NextResponse } from "next/server";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { AppError, getRepo } from "@/lib/db";

export async function GET() {
  try {
    await requireAuth();
    const repo = getRepo();
    const branches = await repo.listBranches();
    return NextResponse.json({ branches });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    await requireRole(["admin", "fc"]);
    const body = (await request.json()) as {
      branch_code?: string;
      branch_name?: string;
    };
    const branch_code = (body.branch_code ?? "").trim();
    const branch_name = (body.branch_name ?? "").trim();
    if (!branch_code) {
      throw new AppError("กรุณากรอกเลขสาขา", 400);
    }
    const repo = getRepo();
    const branch = await repo.ensureBranch(branch_code, branch_name || undefined);
    return NextResponse.json({ branch }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
