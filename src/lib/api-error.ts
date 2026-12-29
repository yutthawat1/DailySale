import { NextResponse } from "next/server";
import { AppError } from "./db";

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("[API Error]", error);
  const message =
    error instanceof Error ? error.message : "เกิดข้อผิดพลาดภายในระบบ";
  return NextResponse.json({ error: message }, { status: 500 });
}
