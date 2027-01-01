"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  UserPlus,
} from "lucide-react";
import { AppLogo } from "@/components/AppLogo";
import { SIGNUP_POSITIONS } from "@/lib/constants";
import type { Branch, SignupPosition } from "@/lib/types";

const DEMO_ACCOUNTS = [
  {
    label: "Admin (สูงสุด)",
    email: "admin@gmail.com",
    password: "password123",
    desc: "จัดการผู้ใช้/แบน/เพิ่ม FC + ดูทุกอย่าง",
    badge: "bg-rose-100 text-rose-700",
  },
  {
    label: "FC",
    email: "fc.somchai@gmail.com",
    password: "password123",
    desc: "ทุกสาขา + Google Sheet + กราฟ 1 เดือน",
    badge: "bg-amber-100 text-amber-800",
  },
  {
    label: "ผู้จัดการร้าน (5400)",
    email: "mgr.5400@gmail.com",
    password: "password123",
    desc: "บันทึกสาขา 5400 + กราฟ 1 สัปดาห์",
    badge: "bg-emerald-100 text-emerald-700",
  },
  {
    label: "พนักงาน (14613)",
    email: "staff.14613@gmail.com",
    password: "password123",
    desc: "บันทึกสาขา 14613 + กราฟ 1 สัปดาห์",
    badge: "bg-sky-100 text-sky-700",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [fcExists, setFcExists] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  // Shared form fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Register-only fields
  const [fullName, setFullName] = useState("");
  const [position, setPosition] = useState<SignupPosition>("พนักงานธรรมดา");
  const [branchCode, setBranchCode] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data.user) {
          router.replace("/");
          return;
        }
        setIsDemoMode(Boolean(data.isDemoMode));
        setFcExists(Boolean(data.fcExists));
        if (Array.isArray(data.branches)) {
          setBranches(data.branches as Branch[]);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingMeta(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { email, password }
          : {
              full_name: fullName,
              email,
              password,
              position,
              branch_code: branchCode,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "ดำเนินการไม่สำเร็จ");
        return;
      }

      setSuccess(
        mode === "login" ? "เข้าสู่ระบบสำเร็จ กำลังพาไปหน้าหลัก..." : "สมัครสมาชิกสำเร็จ กำลังเข้าสู่ระบบ..."
      );
      router.push("/");
      router.refresh();
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setSubmitting(false);
    }
  }

  async function quickDemoLogin(demoEmail: string, demoPassword: string) {
    setMode("login");
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: demoEmail, password: demoPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "เข้าสู่ระบบไม่สำเร็จ");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-[#f6f8f7] to-teal-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Branding Panel */}
        <div className="lg:col-span-5 bg-emerald-700 text-white rounded-3xl p-8 flex flex-col justify-between shadow-lg relative overflow-hidden">
          <div className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-emerald-600/50" />
          <div className="absolute -left-10 -bottom-16 w-56 h-56 rounded-full bg-teal-600/40" />

          <div className="relative z-10">
            <div className="mb-8">
              <AppLogo size="lg" variant="dark" />
            </div>

            <h2 className="text-2xl font-semibold leading-snug mb-4">
              บันทึกยอดขาย เช้า • บ่าย • ดึก
              <br />
              รวมยอดทั้งวันอัตโนมัติ
            </h2>
            <p className="text-emerald-100 text-sm leading-relaxed mb-6">
              ออกแบบมาเพื่อทีมร้านค้าและ FC โดยเฉพาะ รองรับการเรียงคอลัมน์ตามเลขสาขา
              เปรียบเทียบกราฟรายผลัด รายวัน และรายสินค้า พร้อมมุมมองตารางแบบ Google Sheet
            </p>

            <ul className="space-y-2.5 text-sm text-emerald-50">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>แถวสินค้ามาตรฐาน 11 รายการ ลบไม่ได้ + เพิ่ม/ลบสินค้าเองได้</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>บันทึกแยกผลัด เช้า/บ่าย/ดึก และคำนวณ SUM รวมทั้งวันอัตโนมัติ</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>สิทธิผู้ใช้งาน 4 ระดับ: Admin, FC, MG (ผู้จัดการ) และผู้ใช้งานประจำสาขา</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>แยกความต่างระหว่าง &ldquo;ยังไม่กรอก&rdquo; กับเลข 0</span>
              </li>
            </ul>
          </div>

          {!loadingMeta && isDemoMode && (
            <div className="relative z-10 mt-8 pt-6 border-t border-emerald-500/50">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200 mb-3">
                <Database className="w-3.5 h-3.5" />
                <span>บัญชีทดสอบด่วน (รหัสผ่าน: password123)</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => quickDemoLogin(acc.email, acc.password)}
                    disabled={submitting}
                    className="w-full text-left bg-white/10 hover:bg-white/20 border border-white/15 rounded-xl px-3 py-2 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        {acc.label}
                      </span>
                      <span className="text-[11px] text-emerald-100 font-mono">
                        {acc.email}
                      </span>
                    </div>
                    <div className="text-[11px] text-emerald-100/90 mt-0.5">
                      {acc.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-10 shadow-sm border border-slate-200 flex flex-col justify-center">
          <div className="flex bg-slate-100 p-1 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                mode === "login"
                  ? "bg-white text-emerald-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LogIn className="w-4 h-4" />
              เข้าสู่ระบบ
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                mode === "register"
                  ? "bg-white text-emerald-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <UserPlus className="w-4 h-4" />
              สมัครสมาชิก
            </button>
          </div>

          <h3 className="text-xl font-bold text-slate-900 mb-1">
            {mode === "login"
              ? "ยินดีต้อนรับกลับมา"
              : "สร้างบัญชีผู้ใช้งานใหม่"}
          </h3>
          <p className="text-sm text-slate-500 mb-6">
            {mode === "login"
              ? "เข้าสู่ระบบด้วย Gmail และรหัสผ่านของคุณ"
              : "กรอกชื่อ-นามสกุลจริง เลือกตำแหน่ง Gmail และรหัสผ่าน"}
          </p>

          {error && (
            <div className="mb-4 flex items-start gap-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="mb-4 flex items-start gap-2.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl px-4 py-3 text-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    ชื่อ - นามสกุลจริง <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="เช่น สมหญิง ใจงาม"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    ตำแหน่ง <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {SIGNUP_POSITIONS.map((pos) => {
                      const isFcBlocked = pos.value === "FC" && fcExists;
                      const selected = position === pos.value;
                      return (
                        <label
                          key={pos.value}
                          className={`relative flex items-start gap-3 p-3 rounded-xl border transition-all ${
                            isFcBlocked
                              ? "bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed"
                              : selected
                                ? "bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500 cursor-pointer"
                                : "bg-white border-slate-200 hover:border-slate-300 cursor-pointer"
                          }`}
                        >
                          <input
                            type="radio"
                            name="position"
                            value={pos.value}
                            checked={selected}
                            disabled={isFcBlocked}
                            onChange={() => setPosition(pos.value)}
                            className="mt-0.5 accent-emerald-600"
                          />
                          <div className="leading-tight">
                            <div className="text-sm font-semibold text-slate-900">
                              {pos.radioNumber}. {pos.label}
                              {isFcBlocked && (
                                <span className="ml-1.5 text-[10px] font-medium bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full">
                                  มี FC แล้ว
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1">
                              {pos.description}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    เลขสาขา{" "}
                    {position !== "FC" ? (
                      <span className="text-rose-500">*</span>
                    ) : (
                      <span className="text-slate-400 font-normal">(ไม่บังคับสำหรับ FC)</span>
                    )}
                  </label>
                  {branches.length > 0 ? (
                    <select
                      required={position !== "FC"}
                      value={branchCode}
                      onChange={(e) => setBranchCode(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 cursor-pointer"
                    >
                      <option value="">
                        {position === "FC"
                          ? "-- ไม่บังคับสำหรับ FC --"
                          : "-- เลือกเลขสาขา --"}
                      </option>
                      {branches.map((b) => (
                        <option key={b.branch_code} value={b.branch_code}>
                          {b.branch_code} — {b.branch_name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required={position !== "FC"}
                      value={branchCode}
                      onChange={(e) => setBranchCode(e.target.value)}
                      placeholder="เช่น 5400, 14613"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                    />
                  )}
                </div>
              </>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Gmail <span className="text-rose-500">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@gmail.com"
                autoComplete="email"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                รหัสผ่าน <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={mode === "register" ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "register" ? "อย่างน้อย 6 ตัวอักษร" : "กรอกรหัสผ่าน"
                  }
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  กำลังดำเนินการ...
                </>
              ) : mode === "login" ? (
                <>
                  <LogIn className="w-4 h-4" />
                  เข้าสู่ระบบ
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  สมัครสมาชิก
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
