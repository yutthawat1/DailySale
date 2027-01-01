"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
} from "lucide-react";
import { AppLogo } from "@/components/AppLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

interface RecoveryTokens {
  access_token?: string;
  token_hash?: string;
  code?: string;
  demo_token?: string;
}

export default function ResetPasswordPage() {
  const [checking, setChecking] = useState(true);
  const [mode, setMode] = useState<"token" | "otp">("token");
  const [tokens, setTokens] = useState<RecoveryTokens | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const [otpEmail, setOtpEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState<string | null>(null);

  useEffect(() => {
    const hashRaw = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);
    const searchParams = new URLSearchParams(window.location.search);

    const errDesc =
      hashParams.get("error_description") ||
      searchParams.get("error_description") ||
      hashParams.get("error") ||
      searchParams.get("error");

    const accessToken = hashParams.get("access_token");
    const hashType = hashParams.get("type");
    const tokenHash = searchParams.get("token_hash");
    const searchType = searchParams.get("type");
    const code = searchParams.get("code");
    const demoToken = searchParams.get("demo_token");
    const requestedMode = searchParams.get("mode");
    const prefillEmail = searchParams.get("email");

    if (prefillEmail) {
      setOtpEmail(prefillEmail.trim().toLowerCase());
    }

    if (window.location.hash || window.location.search) {
      window.history.replaceState(null, "", "/reset-password");
    }

    if (errDesc) {
      setTokenError(
        "ลิงก์รีเซ็ตรหัสผ่านหมดอายุหรือไม่ถูกต้อง กรุณาขอลิงก์ใหม่อีกครั้งหรือกรอกรหัส OTP จากอีเมลแทน"
      );
      setChecking(false);
      return;
    }

    if (accessToken && hashType === "recovery") {
      setTokens({ access_token: accessToken });
      setMode("token");
    } else if (tokenHash && searchType === "recovery") {
      setTokens({ token_hash: tokenHash });
      setMode("token");
    } else if (code) {
      setTokens({ code });
      setMode("token");
    } else if (demoToken) {
      setTokens({ demo_token: demoToken });
      setMode("token");
    } else if (requestedMode === "otp") {
      setMode("otp");
    } else {
      setTokenError(
        "ไม่พบลิงก์ยืนยันสำหรับรีเซ็ตรหัสผ่าน กรุณาขอลิงก์รีเซ็ตรหัสผ่านใหม่หรือกรอกรหัส OTP จากอีเมล"
      );
    }

    setChecking(false);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "otp") {
      if (!otpEmail.trim()) {
        setError("กรุณากรอก Gmail ที่ใช้สมัครสมาชิก");
        return;
      }
      if (!otpCode.trim()) {
        setError("กรุณากรอกรหัสยืนยัน (OTP) จากอีเมล");
        return;
      }
    } else if (!tokens) {
      setError("ไม่พบโทเค็นยืนยันตัวตน กรุณาขอลิงก์ใหม่อีกครั้ง");
      return;
    }

    if (newPassword.length < 6) {
      setError("รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("รหัสผ่านใหม่และการยืนยันรหัสผ่านไม่ตรงกัน");
      return;
    }

    setSubmitting(true);
    try {
      const body =
        mode === "otp"
          ? {
              email: otpEmail.trim().toLowerCase(),
              otp: otpCode.trim(),
              new_password: newPassword,
            }
          : {
              ...tokens,
              new_password: newPassword,
            };

      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "ไม่สามารถเปลี่ยนรหัสผ่านได้");
        return;
      }
      setResetEmail(data.email ?? "");
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-[#f6f8f7] to-teal-50 dark:from-slate-950 dark:via-slate-900 dark:to-emerald-950/70 flex items-center justify-center p-4 sm:p-6 relative">
      <div className="fixed top-4 right-4 z-30">
        <ThemeToggle compact />
      </div>
      <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 space-y-6">
        <div className="flex flex-col items-center text-center gap-3">
          <AppLogo size="lg" variant="light" />
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              ตั้งรหัสผ่านใหม่
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {mode === "otp"
                ? "กรอก Gmail และรหัสยืนยัน (OTP) ที่ได้รับทางอีเมลเพื่อตั้งรหัสผ่านใหม่"
                : "กำหนดรหัสผ่านใหม่สำหรับเข้าใช้งานระบบ DailySale"}
            </p>
          </div>
        </div>

        {checking ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            กำลังตรวจสอบลิงก์ยืนยัน...
          </div>
        ) : resetEmail !== null ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-3 text-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">เปลี่ยนรหัสผ่านเรียบร้อยแล้ว</div>
                {resetEmail && (
                  <div className="text-xs text-emerald-700 mt-0.5 font-mono">
                    {resetEmail}
                  </div>
                )}
              </div>
            </div>
            <Link
              href="/login"
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm shadow-sm transition-colors flex items-center justify-center gap-2"
            >
              เข้าสู่ระบบด้วยรหัสผ่านใหม่
            </Link>
          </div>
        ) : tokenError && mode !== "otp" ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{tokenError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setTokenError(null);
                setError(null);
                setMode("otp");
              }}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Mail className="w-4 h-4" />
              กรอกรหัส OTP จากอีเมลแทน
            </button>
            <Link
              href="/login?mode=forgot"
              className="w-full py-2.5 px-4 border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 text-emerald-800 font-semibold rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              ขอลิงก์รีเซ็ตรหัสผ่านใหม่
            </Link>
            <Link
              href="/login"
              className="w-full py-2.5 px-4 border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              กลับไปหน้าเข้าสู่ระบบ
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="flex items-start gap-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {mode === "otp" && (
              <>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Gmail <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={otpEmail}
                    onChange={(e) => setOtpEmail(e.target.value)}
                    placeholder="example@gmail.com"
                    autoComplete="email"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    รหัสยืนยัน (OTP) จากอีเมล <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="เช่น 123456"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 font-mono tracking-wider bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                รหัสผ่านใหม่ <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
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

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                ยืนยันรหัสผ่านใหม่ <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showConfirm ? "text" : "password"}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  tabIndex={-1}
                >
                  {showConfirm ? (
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
                  กำลังบันทึกรหัสผ่าน...
                </>
              ) : (
                <>
                  <KeyRound className="w-4 h-4" />
                  บันทึกรหัสผ่านใหม่
                </>
              )}
            </button>

            <Link
              href="/login"
              className="w-full py-2.5 px-4 border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              กลับไปหน้าเข้าสู่ระบบ
            </Link>
          </form>
        )}
      </div>
    </div>
  );
}
