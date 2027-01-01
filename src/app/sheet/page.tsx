import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getBangkokToday } from "@/lib/constants";
import { getRepo, isSupabaseConfigured } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { GoogleSheetWorkspace } from "@/components/GoogleSheetWorkspace";

export const dynamic = "force-dynamic";

export default async function SheetPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role === "user") {
    return (
      <AppShell user={user} isDemoMode={!isSupabaseConfigured()}>
        <div className="bg-white rounded-2xl border border-rose-200 p-10 text-center max-w-lg mx-auto mt-10">
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-slate-900">
            ไม่มีสิทธิ์เข้าถึงหน้า Google Sheet
          </h1>
          <p className="text-sm text-slate-500 mt-2 mb-6">
            หน้านี้สงวนไว้สำหรับผู้ใช้งานระดับ MG, FC และ Admin เท่านั้น
          </p>
          <Link
            href="/"
            className="inline-flex px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
          >
            กลับหน้าหลัก
          </Link>
        </div>
      </AppShell>
    );
  }

  const today = getBangkokToday();
  const initialData = await getRepo().getSheetData(today, user);

  return (
    <AppShell user={user} isDemoMode={!isSupabaseConfigured()}>
      <GoogleSheetWorkspace user={user} initialData={initialData} />
    </AppShell>
  );
}
