"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  ClipboardList,
  Database,
  FileSpreadsheet,
  LogOut,
  Menu,
  ShieldCheck,
  UserCircle2,
  X,
} from "lucide-react";
import { AppLogo } from "@/components/AppLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { UserProfile } from "@/lib/types";
import { roleLabel } from "@/lib/constants";

interface AppShellProps {
  user: UserProfile;
  isDemoMode: boolean;
  children: React.ReactNode;
}

export function AppShell({ user, isDemoMode, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes("type=recovery") && hash.includes("access_token=")) {
      router.replace(`/reset-password${hash}`);
    }
  }, [router]);
  const [loggingOut, setLoggingOut] = useState(false);

  const navItems = [
    { href: "/", label: "บันทึกยอดขาย", icon: ClipboardList, show: true },
    { href: "/charts", label: "กราฟเปรียบเทียบ", icon: BarChart3, show: true },
    {
      href: "/sheet",
      label: "Google Sheet",
      icon: FileSpreadsheet,
      show: user.role === "admin" || user.role === "fc" || user.role === "mg",
    },
    {
      href: "/admin",
      label: "จัดการผู้ใช้",
      icon: ShieldCheck,
      show: user.role === "admin" || user.role === "fc" || user.role === "mg",
    },
  ].filter((item) => item.show);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const roleBadgeClass =
    user.role === "admin"
      ? "bg-rose-100 text-rose-700 border-rose-200"
      : user.role === "fc"
        ? "bg-amber-100 text-amber-800 border-amber-200"
        : user.role === "mg"
          ? "bg-indigo-100 text-indigo-700 border-indigo-200"
          : "bg-emerald-100 text-emerald-700 border-emerald-200";

  return (
    <div className="min-h-screen flex flex-col">
      {isDemoMode && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-xs text-amber-900 flex items-center justify-center gap-2">
          <Database className="w-3.5 h-3.5 shrink-0 text-amber-700" />
          <span>
            <strong>โหมดทดสอบในเครื่อง (Local Demo Mode)</strong> — กำลังใช้ฐานข้อมูลจำลอง{" "}
            <code className="bg-amber-100 px-1 rounded">.data/dailysale-db.json</code>{" "}
            หากต้องการเชื่อม Supabase จริงให้ตั้งค่า{" "}
            <code className="bg-amber-100 px-1 rounded">.env.local</code>
          </span>
        </div>
      )}

      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-xs">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link href="/" prefetch={false} className="shrink-0 hover:opacity-90 transition-opacity">
              <AppLogo size="sm" variant="light" />
            </Link>

            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="hidden md:flex items-center gap-3">
            <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <UserCircle2 className="w-5 h-5 text-slate-400 shrink-0" />
              <div className="leading-tight">
                <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <span>{user.full_name}</span>
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${roleBadgeClass}`}
                  >
                    {roleLabel(user.role)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  {user.position}
                  {user.branch_code ? ` · สาขา ${user.branch_code}` : " · ทุกสาขา"}
                </div>
              </div>
            </div>

            <ThemeToggle compact />

            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-4 h-4" />
              ออกจากระบบ
            </button>
          </div>

          <div className="md:hidden flex items-center gap-1.5">
            <ThemeToggle compact />
            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
            <div className="pb-2 mb-2 border-b border-slate-100">
              <div className="text-sm font-semibold text-slate-900">
                {user.full_name}
              </div>
              <div className="text-xs text-slate-500">
                {user.position}
                {user.branch_code ? ` · สาขา ${user.branch_code}` : " · ทุกสาขา"}
              </div>
            </div>
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                    active
                      ? "bg-emerald-50 text-emerald-700"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </Link>
              );
            })}
            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-600 hover:bg-rose-50"
            >
              <LogOut className="w-4 h-4" />
              ออกจากระบบ
            </button>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {children}
      </main>
    </div>
  );
}
