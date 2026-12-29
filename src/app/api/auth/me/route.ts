import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { getRepo, isSupabaseConfigured } from "@/lib/db";
import { isGoogleSheetsConfigured } from "@/lib/google-sheets";

export async function GET() {
  try {
    const user = await getSessionUser();
    const repo = getRepo();
    const [fcExists, branches] = await Promise.all([
      repo.hasAnyFC(),
      repo.listBranches(),
    ]);

    return NextResponse.json({
      user,
      isDemoMode: !isSupabaseConfigured(),
      fcExists,
      googleSheetsConfigured: isGoogleSheetsConfigured(),
      branches,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
