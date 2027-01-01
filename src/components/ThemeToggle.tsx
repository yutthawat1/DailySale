"use client";

import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import {
  THEME_EVENT,
  THEME_STORAGE_KEY,
  applyTheme,
  getResolvedTheme,
  type ThemeMode,
} from "@/lib/theme";

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({ compact = false, className = "" }: ThemeToggleProps) {
  const [mounted, setMounted] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>("light");

  useEffect(() => {
    setTheme(getResolvedTheme());
    setMounted(true);

    const onThemeChange = (e: Event) => {
      const next = (e as CustomEvent<ThemeMode>).detail;
      if (next === "dark" || next === "light") {
        setTheme(next);
      } else {
        setTheme(getResolvedTheme());
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && (e.newValue === "dark" || e.newValue === "light")) {
        applyTheme(e.newValue, false);
      }
    };

    window.addEventListener(THEME_EVENT, onThemeChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, onThemeChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const isDark = mounted && theme === "dark";
  const label = isDark ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด";

  function handleToggle() {
    const next: ThemeMode = isDark ? "light" : "dark";
    applyTheme(next, true);
    setTheme(next);
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer ${
        compact ? "p-2" : "px-3 py-2 text-sm font-medium"
      } ${className}`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-400 shrink-0" />
      ) : (
        <Moon className="w-4 h-4 shrink-0" />
      )}
      {!compact && (
        <span className="hidden sm:inline whitespace-nowrap">
          {isDark ? "โหมดสว่าง" : "โหมดมืด"}
        </span>
      )}
    </button>
  );
}
