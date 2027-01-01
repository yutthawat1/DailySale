import React from "react";

interface AppLogoProps {
  size?: "sm" | "lg";
  variant?: "light" | "dark";
}

export function AppLogo({ size = "sm", variant = "light" }: AppLogoProps) {
  const isLg = size === "lg";
  const isDark = variant === "dark";

  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`relative shrink-0 overflow-hidden shadow-sm ring-1 ${
          isLg
            ? "w-12 h-12 rounded-2xl ring-white/25"
            : "w-9 h-9 rounded-xl ring-emerald-700/15"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/app-icon-sm.webp"
          alt="DailySale"
          width={isLg ? 48 : 36}
          height={isLg ? 48 : 36}
          decoding="async"
          className="w-full h-full object-cover"
        />
      </div>
      <div className="leading-tight">
        <div
          className={`font-bold tracking-tight ${
            isLg ? "text-2xl" : "text-base"
          } ${isDark ? "text-white" : "text-slate-900"}`}
        >
          DailySale
        </div>
        <div
          className={`font-medium ${
            isLg ? "text-xs" : "text-[11px]"
          } ${isDark ? "text-emerald-100" : "text-slate-500"}`}
        >
          บันทึกยอดขายรายวัน
        </div>
      </div>
    </div>
  );
}
