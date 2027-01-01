import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { getRepo, isSupabaseConfigured } from "@/lib/db";
import { AppShell } from "@/components/AppShell";
import { AdminWorkspace } from "@/components/AdminWorkspace";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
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
            ไม่มีสิทธิ์เข้าถึงหน้าจัดการผู้ใช้
          </h1>
          <p className="text-sm text-slate-500 mt-2 mb-6">
            หน้านี้สงวนไว้สำหรับ Admin, FC และ MG (ผู้จัดการ) เท่านั้น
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

  const repo = getRepo();
  const [allUsers, allBranches] = await Promise.all([
    repo.listUsers(),
    repo.listBranches(),
  ]);

  const initialUsers =
    user.role === "fc"
      ? allUsers.filter((u) => u.role === "mg")
      : user.role === "mg"
        ? allUsers.filter(
            (u) =>
              Boolean(user.branch_code) &&
              u.branch_code === user.branch_code &&
              u.role !== "admin" &&
              u.role !== "fc"
          )
        : allUsers;
  const initialBranches =
    user.role === "fc"
      ? []
      : user.role === "mg"
        ? allBranches.filter((b) => b.branch_code === user.branch_code)
        : allBranches;

  return (
    <AppShell user={user} isDemoMode={!isSupabaseConfigured()}>
      <AdminWorkspace
        currentAdmin={user}
        initialUsers={initialUsers}
        initialBranches={initialBranches}
      />
    </AppShell>
  );
}
