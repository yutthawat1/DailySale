"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AlertCircle, Calendar } from "lucide-react";
import { ChartsContentSkeleton } from "@/components/Skeletons";
import {
  addDays,
  formatThaiDateFull,
  getBangkokToday,
  maxHistoryDaysForRole,
  sumNullable,
} from "@/lib/constants";
import {
  fetchJsonCached,
  getClientCache,
  setClientCache,
} from "@/lib/client-cache";
import type { ChartsPayload, SalesEntry, ShiftType, UserProfile } from "@/lib/types";

const ChartsPanels = dynamic(
  () => import("@/components/ChartsPanels").then((m) => m.ChartsPanels),
  {
    ssr: false,
    loading: () => <ChartsContentSkeleton />,
  }
);

interface ChartsWorkspaceProps {
  user: UserProfile;
  initialData?: ChartsPayload;
}

export function ChartsWorkspace({ user, initialData }: ChartsWorkspaceProps) {
  const today = useMemo(
    () => initialData?.endDate ?? getBangkokToday(),
    [initialData?.endDate]
  );
  const maxDays = maxHistoryDaysForRole(user.role);
  const minDate = maxDays ? addDays(today, -(maxDays - 1)) : undefined;

  const [date, setDate] = useState(initialData?.date ?? today);
  const [days, setDays] = useState<number>(
    initialData?.effectiveDays ?? (maxDays === 7 ? 7 : 30)
  );
  const [selectedRowId, setSelectedRowId] = useState(
    initialData?.selectedRow.id ?? "fixed_sales"
  );
  const [selectedShift, setSelectedShift] = useState<ShiftType>(
    initialData?.selectedShift ?? "total"
  );
  const [dailyChartType, setDailyChartType] = useState<"line" | "bar">("line");
  const [productMetricField, setProductMetricField] = useState<"val1" | "val2">(
    "val1"
  );

  const [data, setData] = useState<ChartsPayload | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);
  const skipInitialFetch = useRef(Boolean(initialData));

  const loadCharts = useCallback(
    async (targetDate: string, targetDays: number) => {
      const ttlMs = targetDate < today ? 600_000 : 60_000;
      const cacheKey = `charts:${user.role}:${targetDate}:${targetDays}`;

      // Zero-network slice: reuse cached 30-day payload when viewing 7 days for same date
      if (targetDays === 7) {
        const thirtyDay = getClientCache<ChartsPayload>(
          `charts:${user.role}:${targetDate}:30`,
          ttlMs
        );
        if (thirtyDay && thirtyDay.dailyTrend.length >= 7) {
          const slicedTrend = thirtyDay.dailyTrend.slice(-7);
          const slicedPayload: ChartsPayload = {
            ...thirtyDay,
            effectiveDays: 7,
            startDate: slicedTrend[0]?.date ?? thirtyDay.startDate,
            dailyTrend: slicedTrend,
          };
          setClientCache(cacheKey, slicedPayload);
          setData(slicedPayload);
          setLoading(false);
          setError(null);
          return;
        }
      }

      const cached = getClientCache<ChartsPayload>(cacheKey, ttlMs);
      if (cached) {
        setData(cached);
        setLoading(false);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          date: targetDate,
          days: String(targetDays),
          rowId: "fixed_sales",
          shift: "total",
          shiftMetricRowId: "fixed_sales",
        });
        const payload = await fetchJsonCached<ChartsPayload>(
          cacheKey,
          `/api/charts?${qs.toString()}`,
          { ttlMs }
        );
        setData(payload);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้"
        );
      } finally {
        setLoading(false);
      }
    },
    [today, user.role]
  );

  useEffect(() => {
    if (initialData) {
      setClientCache(
        `charts:${user.role}:${initialData.date}:${initialData.effectiveDays}`,
        initialData
      );
    }
  }, [initialData, user.role]);

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    loadCharts(date, days);
  }, [date, days, loadCharts]);

  const activeRow = useMemo(() => {
    if (!data) return null;
    return (
      data.availableRows.find((r) => r.id === selectedRowId) ??
      data.selectedRow
    );
  }, [data, selectedRowId]);

  useEffect(() => {
    if (activeRow && activeRow.value_count === 1) {
      setProductMetricField("val1");
    }
  }, [activeRow]);

  const dateEntryMap = useMemo(() => {
    const map = new Map<string, SalesEntry>();
    if (!data?.dateEntries) return map;
    for (const e of data.dateEntries) {
      map.set(`${e.branch_code}:${e.shift}:${e.row_id}`, e);
    }
    return map;
  }, [data?.dateEntries]);

  const trendChartData = useMemo(() => {
    if (!data) return [];
    return data.dailyTrend.map((point) => ({
      label: point.label,
      date: point.date,
      ...point.values,
    }));
  }, [data]);

  const shiftChartData = useMemo(() => {
    if (!data) return [];
    return data.shiftComparison.map((p) => ({
      branch: `สาขา ${p.branch_code}`,
      เช้า: p.morning ?? 0,
      บ่าย: p.afternoon ?? 0,
      ดึก: p.night ?? 0,
    }));
  }, [data]);

  const productChartData = useMemo(() => {
    if (!data || !activeRow) return [];
    const useVal2 = productMetricField === "val2" && activeRow.value_count === 2;
    const unit = useVal2 ? activeRow.unit2 ?? "" : activeRow.unit1;

    if (!data.dateEntries) {
      return data.productComparison.map((p) => ({
        branch: `สาขา ${p.branch_code}`,
        value: useVal2 ? p.val2 ?? 0 : p.val1 ?? 0,
        unit,
      }));
    }

    return data.branches.map((branch) => {
      if (selectedShift === "total") {
        const t = dateEntryMap.get(`${branch.branch_code}:total:${activeRow.id}`);
        const m = dateEntryMap.get(`${branch.branch_code}:morning:${activeRow.id}`);
        const a = dateEntryMap.get(`${branch.branch_code}:afternoon:${activeRow.id}`);
        const n = dateEntryMap.get(`${branch.branch_code}:night:${activeRow.id}`);
        const raw = useVal2
          ? t?.val2 ?? sumNullable([m?.val2, a?.val2, n?.val2])
          : t?.val1 ?? sumNullable([m?.val1, a?.val1, n?.val1]);
        return {
          branch: `สาขา ${branch.branch_code}`,
          value: raw ?? 0,
          unit,
        };
      }
      const entry = dateEntryMap.get(
        `${branch.branch_code}:${selectedShift}:${activeRow.id}`
      );
      return {
        branch: `สาขา ${branch.branch_code}`,
        value: (useVal2 ? entry?.val2 : entry?.val1) ?? 0,
        unit,
      };
    });
  }, [data, activeRow, selectedShift, productMetricField, dateEntryMap]);

  const activeUnit =
    activeRow && productMetricField === "val2" && activeRow.value_count === 2
      ? activeRow.unit2 ?? ""
      : activeRow?.unit1 ?? "บาท";

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            กราฟเปรียบเทียบยอดขาย
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {formatThaiDateFull(date)} ·{" "}
            <span className="font-medium text-emerald-700">
              {user.role === "user"
                ? "สิทธิผู้ใช้ปกติ: ดูย้อนหลังได้สูงสุด 1 สัปดาห์ (7 วัน)"
                : user.role === "mg"
                  ? "สิทธิ MG: ดูย้อนหลังได้สูงสุด 1 สัปดาห์ (7 วัน)"
                  : user.role === "fc"
                    ? "สิทธิ FC: ดูย้อนหลังได้สูงสุด 1 เดือน (30 วัน)"
                    : "สิทธิ Admin: ดูข้อมูลย้อนหลังได้ไม่จำกัด"}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            <Calendar className="w-4 h-4 text-slate-500" />
            <label className="text-xs font-medium text-slate-600">วันที่</label>
            <input
              type="date"
              value={date}
              min={minDate}
              max={today}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
              className="bg-transparent text-sm font-semibold text-slate-900 focus:outline-none"
            />
          </div>

          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setDays(7)}
              className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                days === 7
                  ? "bg-white text-emerald-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              7 วัน (1 สัปดาห์)
            </button>
            {user.role !== "user" && user.role !== "mg" && (
              <button
                type="button"
                onClick={() => setDays(30)}
                className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                  days === 30
                    ? "bg-white text-emerald-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                30 วัน (1 เดือน)
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <ChartsContentSkeleton />
      ) : (
        <ChartsPanels
          data={data}
          date={date}
          activeRow={activeRow}
          activeUnit={activeUnit}
          selectedRowId={selectedRowId}
          setSelectedRowId={setSelectedRowId}
          selectedShift={selectedShift}
          setSelectedShift={setSelectedShift}
          dailyChartType={dailyChartType}
          setDailyChartType={setDailyChartType}
          productMetricField={productMetricField}
          setProductMetricField={setProductMetricField}
          shiftChartData={shiftChartData}
          trendChartData={trendChartData}
          productChartData={productChartData}
        />
      )}
    </div>
  );
}
