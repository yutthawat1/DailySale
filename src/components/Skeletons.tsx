import React from "react";

function Sk({ className = "" }: { className?: string }) {
  return (
    <div
      className={`skeleton-shimmer rounded-lg ${className}`}
      aria-hidden="true"
    />
  );
}

export function ShellSkeleton({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-xs">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <Sk className="w-9 h-9 rounded-xl" />
              <div className="space-y-1.5">
                <Sk className="w-20 h-4" />
                <Sk className="w-24 h-2.5" />
              </div>
            </div>
            <div className="hidden md:flex items-center gap-2">
              <Sk className="w-28 h-9 rounded-lg" />
              <Sk className="w-32 h-9 rounded-lg" />
              <Sk className="w-28 h-9 rounded-lg" />
              <Sk className="w-24 h-9 rounded-lg" />
            </div>
          </div>
          <div className="hidden md:flex items-center gap-3">
            <Sk className="w-44 h-11 rounded-xl" />
            <Sk className="w-28 h-9 rounded-lg" />
          </div>
          <Sk className="md:hidden w-9 h-9 rounded-lg" />
        </div>
      </header>
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {children}
      </main>
    </div>
  );
}

export function DailyEntryFormSkeleton() {
  return (
    <div className="p-4 sm:p-5" role="status" aria-label="กำลังโหลดข้อมูลยอดขาย">
      {/* Mobile card skeleton */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <Sk className="h-4 w-32" />
              <Sk className="h-5 w-12 rounded-full" />
            </div>
            <div className={i >= 4 ? "grid grid-cols-2 gap-2.5" : "grid grid-cols-1"}>
              <Sk className="h-11 w-full rounded-lg" />
              {i >= 4 && <Sk className="h-11 w-full rounded-lg" />}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop table skeleton */}
      <div className="hidden md:block space-y-3">
        <div className="grid grid-cols-12 gap-4 pb-2.5 border-b border-slate-200">
          <Sk className="col-span-1 h-4 w-6" />
          <Sk className="col-span-3 h-4 w-28" />
          <Sk className="col-span-3 h-4 w-20" />
          <Sk className="col-span-3 h-4 w-24" />
          <Sk className="col-span-2 h-4 w-16 ml-auto" />
        </div>
        {Array.from({ length: 11 }).map((_, i) => (
          <div
            key={i}
            className="grid grid-cols-12 gap-4 items-center py-1.5 border-b border-slate-100 last:border-b-0"
          >
            <Sk className="col-span-1 h-3.5 w-5" />
            <Sk className="col-span-3 h-4 w-32" />
            <div className="col-span-3">
              <Sk className="h-8 w-full rounded-lg" />
            </div>
            <div className="col-span-3">
              {i >= 4 ? (
                <Sk className="h-8 w-full rounded-lg" />
              ) : (
                <Sk className="h-3.5 w-6" />
              )}
            </div>
            <div className="col-span-2 flex justify-end">
              <Sk className="h-6 w-14 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DailySalesSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="กำลังโหลดหน้าบันทึกยอดขาย">
      {/* Controls card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <Sk className="h-6 w-48" />
            <Sk className="h-4 w-64" />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Sk className="h-10 w-44 rounded-xl" />
            <Sk className="h-10 w-40 rounded-xl" />
            <Sk className="h-10 w-36 rounded-xl" />
          </div>
        </div>
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
          <Sk className="h-4 w-16" />
          <Sk className="h-10 w-36 rounded-xl" />
          <Sk className="h-10 w-36 rounded-xl" />
          <Sk className="h-10 w-36 rounded-xl" />
        </div>
      </div>

      {/* Entry form card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <Sk className="h-5 w-60" />
            <Sk className="h-3.5 w-80 max-w-full" />
          </div>
          <Sk className="h-9 w-28 rounded-xl" />
        </div>
        <DailyEntryFormSkeleton />
        <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Sk className="h-4 w-64" />
          <Sk className="h-10 w-48 rounded-xl" />
        </div>
      </div>

      {/* Summary table card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <Sk className="h-5 w-56" />
            <Sk className="h-3.5 w-72 max-w-full" />
          </div>
          <Sk className="h-9 w-52 rounded-lg" />
        </div>
        <div className="p-4 space-y-2.5 overflow-hidden">
          <div className="flex gap-2">
            <Sk className="h-9 w-40 shrink-0" />
            <Sk className="h-9 w-20 shrink-0" />
            {Array.from({ length: 7 }).map((_, i) => (
              <Sk key={i} className="h-9 w-28 shrink-0" />
            ))}
          </div>
          {Array.from({ length: 6 }).map((_, r) => (
            <div key={r} className="flex gap-2">
              <Sk className="h-7 w-40 shrink-0" />
              <Sk className="h-7 w-20 shrink-0" />
              {Array.from({ length: 7 }).map((__, c) => (
                <Sk key={c} className="h-7 w-28 shrink-0" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const BAR_HEIGHTS = [42, 68, 55, 84, 62, 74, 48];

export function ChartsContentSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="กำลังโหลดกราฟยอดขาย">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {[0, 1].map((cardIdx) => (
          <div
            key={cardIdx}
            className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4"
          >
            <div className="space-y-2">
              <Sk className="h-5 w-64 max-w-full" />
              <Sk className="h-3.5 w-52 max-w-full" />
            </div>
            <div className="h-[340px] rounded-xl bg-slate-50 border border-slate-100 p-6 flex items-end justify-around gap-3">
              {BAR_HEIGHTS.map((h, i) => (
                <div
                  key={i}
                  className="flex-1 flex items-end justify-center gap-1 h-full"
                >
                  {cardIdx === 0 ? (
                    <>
                      <div
                        className="skeleton-shimmer w-full max-w-[16px] rounded-t-md"
                        style={{ height: `${Math.max(20, h - 10)}%` }}
                        aria-hidden="true"
                      />
                      <div
                        className="skeleton-shimmer w-full max-w-[16px] rounded-t-md"
                        style={{ height: `${h}%` }}
                        aria-hidden="true"
                      />
                      <div
                        className="skeleton-shimmer w-full max-w-[16px] rounded-t-md"
                        style={{ height: `${Math.max(25, h - 18)}%` }}
                        aria-hidden="true"
                      />
                    </>
                  ) : (
                    <div
                      className="skeleton-shimmer w-full max-w-[28px] rounded-t-md"
                      style={{ height: `${h}%` }}
                      aria-hidden="true"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Chart 3 skeleton */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <Sk className="h-5 w-72 max-w-full" />
            <Sk className="h-3.5 w-64 max-w-full" />
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Sk className="h-10 w-48 rounded-xl" />
            <Sk className="h-10 w-36 rounded-xl" />
          </div>
        </div>
        <div className="h-[340px] rounded-xl bg-slate-50 border border-slate-100 p-6 flex items-end justify-around gap-4">
          {BAR_HEIGHTS.map((h, i) => (
            <div
              key={i}
              className="skeleton-shimmer flex-1 max-w-[68px] rounded-t-lg"
              style={{ height: `${Math.min(92, h + 8)}%` }}
              aria-hidden="true"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ChartsSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="กำลังโหลดหน้ากราฟ">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <Sk className="h-6 w-52" />
          <Sk className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Sk className="h-10 w-44 rounded-xl" />
          <Sk className="h-10 w-56 rounded-xl" />
        </div>
      </div>
      <ChartsContentSkeleton />
    </div>
  );
}

export function SheetGridSkeleton() {
  return (
    <div
      className="bg-white rounded-2xl border border-slate-300 shadow-xs overflow-hidden"
      role="status"
      aria-label="กำลังโหลดตารางยอดขาย"
    >
      <div className="bg-[#f8fafc] border-b border-slate-300 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <Sk className="h-5 w-56" />
        <Sk className="h-4 w-48" />
      </div>
      <div className="p-3 space-y-2 overflow-hidden">
        <div className="flex gap-1.5">
          <Sk className="hidden sm:block h-6 w-10 shrink-0" />
          <Sk className="h-6 w-44 shrink-0" />
          <Sk className="h-6 w-24 shrink-0" />
          {Array.from({ length: 7 }).map((_, i) => (
            <Sk key={i} className="h-6 w-28 shrink-0" />
          ))}
        </div>
        <div className="flex gap-1.5">
          <Sk className="hidden sm:block h-10 w-10 shrink-0" />
          <Sk className="h-10 w-44 shrink-0" />
          <Sk className="h-10 w-24 shrink-0" />
          {Array.from({ length: 7 }).map((_, i) => (
            <Sk key={i} className="h-10 w-28 shrink-0" />
          ))}
        </div>
        {Array.from({ length: 11 }).map((_, r) => (
          <div key={r} className="flex gap-1.5">
            <Sk className="hidden sm:block h-7 w-10 shrink-0" />
            <Sk className="h-7 w-44 shrink-0" />
            <Sk className="h-7 w-24 shrink-0" />
            {Array.from({ length: 7 }).map((__, c) => (
              <Sk key={c} className="h-7 w-28 shrink-0" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function GoogleSheetSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="กำลังโหลดหน้า Google Sheet">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Sk className="w-10 h-10 rounded-xl shrink-0" />
            <div className="space-y-2">
              <Sk className="h-6 w-60 max-w-full" />
              <Sk className="h-3.5 w-72 max-w-full" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Sk className="h-9 w-40 rounded-xl" />
            <Sk className="h-9 w-9 rounded-xl" />
            <Sk className="h-9 w-36 rounded-xl" />
            <Sk className="h-9 w-16 rounded-xl" />
            <Sk className="h-9 w-36 rounded-xl" />
          </div>
        </div>
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <Sk className="h-3.5 w-44" />
          <div className="flex gap-1.5 overflow-hidden">
            {Array.from({ length: 12 }).map((_, i) => (
              <Sk key={i} className="h-7 w-16 shrink-0 rounded-lg" />
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
          {Array.from({ length: 5 }).map((_, i) => (
            <Sk key={i} className="h-8 w-24 rounded-lg" />
          ))}
        </div>
      </div>
      <SheetGridSkeleton />
    </div>
  );
}

export function AdminTableSkeleton() {
  return (
    <div role="status" aria-label="กำลังโหลดรายชื่อผู้ใช้">
      {/* Mobile card skeleton */}
      <div className="md:hidden divide-y divide-slate-100">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5 flex-1">
                <Sk className="h-4 w-36" />
                <Sk className="h-3 w-48 max-w-full" />
              </div>
              <Sk className="h-5 w-14 rounded-full shrink-0" />
            </div>
            <div className="flex gap-1.5">
              <Sk className="h-5 w-20 rounded-full" />
              <Sk className="h-5 w-24 rounded-full" />
              <Sk className="h-5 w-16 rounded-full" />
            </div>
            <div className="flex gap-2">
              <Sk className="h-8 flex-1 rounded-lg" />
              <Sk className="h-8 flex-1 rounded-lg" />
              <Sk className="h-8 w-14 rounded-lg" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop table skeleton */}
      <div className="hidden md:block p-4 space-y-3 overflow-hidden">
        <div className="grid grid-cols-12 gap-3 pb-2.5 border-b border-slate-200">
          <Sk className="col-span-3 h-4 w-28" />
          <Sk className="col-span-3 h-4 w-20" />
          <Sk className="col-span-2 h-4 w-20" />
          <Sk className="col-span-1 h-4 w-12" />
          <Sk className="col-span-1 h-4 w-12" />
          <Sk className="col-span-2 h-4 w-16 ml-auto" />
        </div>
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="grid grid-cols-12 gap-3 items-center py-2 border-b border-slate-100 last:border-b-0"
          >
            <Sk className="col-span-3 h-4 w-32" />
            <Sk className="col-span-3 h-3.5 w-40 max-w-full" />
            <Sk className="col-span-2 h-6 w-24 rounded-full" />
            <Sk className="col-span-1 h-4 w-12" />
            <Sk className="col-span-1 h-6 w-14 rounded-full" />
            <div className="col-span-2 flex justify-end gap-1.5">
              <Sk className="h-7 w-7 rounded-lg" />
              <Sk className="h-7 w-7 rounded-lg" />
              <Sk className="h-7 w-7 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="กำลังโหลดหน้าจัดการผู้ใช้">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Sk className="w-10 h-10 rounded-xl shrink-0" />
          <div className="space-y-2">
            <Sk className="h-6 w-56" />
            <Sk className="h-3.5 w-72 max-w-full" />
          </div>
        </div>
        <Sk className="h-10 w-52 rounded-xl" />
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2.5 flex-1">
            <Sk className="h-10 flex-1 min-w-[200px] max-w-sm rounded-xl" />
            <Sk className="h-10 w-32 rounded-xl" />
          </div>
          <Sk className="h-10 w-40 rounded-xl" />
        </div>
        <AdminTableSkeleton />
      </div>
    </div>
  );
}

export function LoginSkeleton() {
  return (
    <div
      className="min-h-screen bg-gradient-to-br from-emerald-50 via-[#f6f8f7] to-teal-50 flex items-center justify-center p-4 sm:p-6"
      role="status"
      aria-label="กำลังโหลดหน้าเข้าสู่ระบบ"
    >
      <div className="w-full max-w-5xl grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 bg-emerald-700 rounded-3xl p-8 flex flex-col justify-between shadow-lg min-h-[320px]">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-white/20 animate-pulse" />
              <div className="space-y-2">
                <div className="h-6 w-28 rounded-lg bg-white/20 animate-pulse" />
                <div className="h-3 w-36 rounded-lg bg-white/15 animate-pulse" />
              </div>
            </div>
            <div className="space-y-2.5 pt-4">
              <div className="h-6 w-56 rounded-lg bg-white/20 animate-pulse" />
              <div className="h-6 w-44 rounded-lg bg-white/20 animate-pulse" />
            </div>
            <div className="space-y-2 pt-2">
              <div className="h-3.5 w-full rounded bg-white/15 animate-pulse" />
              <div className="h-3.5 w-5/6 rounded bg-white/15 animate-pulse" />
              <div className="h-3.5 w-4/6 rounded bg-white/15 animate-pulse" />
            </div>
          </div>
        </div>
        <div className="lg:col-span-7 bg-white rounded-3xl p-6 sm:p-10 shadow-sm border border-slate-200 flex flex-col justify-center space-y-5">
          <Sk className="h-12 w-full rounded-xl" />
          <div className="space-y-2">
            <Sk className="h-6 w-44" />
            <Sk className="h-4 w-64 max-w-full" />
          </div>
          <div className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <Sk className="h-4 w-16" />
              <Sk className="h-11 w-full rounded-xl" />
            </div>
            <div className="space-y-1.5">
              <Sk className="h-4 w-20" />
              <Sk className="h-11 w-full rounded-xl" />
            </div>
            <Sk className="h-12 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
