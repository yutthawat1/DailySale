"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  BarChart3,
  Calendar,
  LineChart as LineChartIcon,
  Loader2,
  PackageSearch,
} from "lucide-react";
import {
  ALL_SHIFTS,
  SHIFT_LABELS,
  addDays,
  formatThaiDateFull,
  getBangkokToday,
  sumNullable,
} from "@/lib/constants";
import { getClientCache, setClientCache } from "@/lib/client-cache";
import type { ChartsPayload, SalesEntry, ShiftType, UserProfile } from "@/lib/types";

const BRANCH_COLORS = [
  "#059669",
  "#0284c7",
  "#d97706",
  "#7c3aed",
  "#e11d48",
  "#0d9488",
  "#4f46e5",
  "#ea580c",
];

interface ChartsWorkspaceProps {
  user: UserProfile;
  initialData?: ChartsPayload;
}

export function ChartsWorkspace({ user, initialData }: ChartsWorkspaceProps) {
  const today = useMemo(() => initialData?.endDate ?? getBangkokToday(), [initialData?.endDate]);
  const maxDays = user.role === "user" ? 7 : user.role === "fc" ? 30 : null;
  const minDate = maxDays ? addDays(today, -(maxDays - 1)) : undefined;

  const [date, setDate] = useState(initialData?.date ?? today);
  const [days, setDays] = useState<number>(
    initialData?.effectiveDays ?? (user.role === "user" ? 7 : 30)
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
      const cacheKey = `charts:${user.role}:${targetDate}:${targetDays}`;
      const cached = getClientCache<ChartsPayload>(cacheKey, 30_000);
      if (cached) {
        setData(cached);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const qs = new URLSearchParams({
          date: targetDate,
          days: String(targetDays),
          rowId: "fixed_sales",
          shift: "total",
          shiftMetricRowId: "fixed_sales",
        });
        const res = await fetch(`/api/charts?${qs.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json.error ?? "โหลดข้อมูลกราฟไม่สำเร็จ");
          return;
        }
        const payload = json as ChartsPayload;
        setClientCache(cacheKey, payload);
        setData(payload);
      } catch {
        setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      } finally {
        setLoading(false);
      }
    },
    [user.role]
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

  // Computed instantaneously on the client from dateEntries (zero network requests!)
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
            {user.role !== "user" && (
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

      {loading && !data ? (
        <div className="py-24 flex items-center justify-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
          กำลังโหลดกราฟยอดขาย...
        </div>
      ) : (
        <>
          {/* 2 Primary Charts Side-by-Side on XL */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Chart 1: Shift-by-Shift Sales per Branch */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-start justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-emerald-600" />
                    กราฟที่ 1: ยอดขายรายผลัดของทุกสาขาที่บันทึกแล้ว
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    เปรียบเทียบผลัด เช้า • บ่าย • ดึก ประจำวันที่ {date} (หน่วย: บาท)
                  </p>
                </div>
              </div>
              <div className="h-[340px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={shiftChartData}
                    margin={{ top: 10, right: 16, left: 8, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="branch"
                      tick={{ fontSize: 12, fill: "#475569" }}
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: "#475569" }}
                      tickFormatter={(v) =>
                        typeof v === "number" ? v.toLocaleString("th-TH") : String(v)
                      }
                    />
                    <Tooltip
                      formatter={(value: number) => [
                        `${value.toLocaleString("th-TH")} บาท`,
                        "",
                      ]}
                      contentStyle={{
                        borderRadius: "12px",
                        borderColor: "#e2e8f0",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Bar dataKey="เช้า" fill="#f59e0b" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="บ่าย" fill="#0ea5e9" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                    <Bar dataKey="ดึก" fill="#4f46e5" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Daily Sales Trend across branches */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-start justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <LineChartIcon className="w-5 h-5 text-sky-600" />
                    กราฟที่ 2: ยอดขายรายวันของทุกสาขาที่บันทึกแล้ว
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ช่วงวันที่ {data?.startDate} ถึง {data?.endDate} ({data?.effectiveDays} วัน · หน่วย: บาท)
                  </p>
                </div>
                <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setDailyChartType("line")}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      dailyChartType === "line"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500"
                    }`}
                  >
                    เส้น
                  </button>
                  <button
                    type="button"
                    onClick={() => setDailyChartType("bar")}
                    className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                      dailyChartType === "bar"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-500"
                    }`}
                  >
                    แท่ง
                  </button>
                </div>
              </div>
              <div className="h-[340px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {dailyChartType === "line" ? (
                    <LineChart
                      data={trendChartData}
                      margin={{ top: 10, right: 16, left: 8, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: "#475569" }}
                      />
                      <YAxis
                        tick={{ fontSize: 12, fill: "#475569" }}
                        tickFormatter={(v) =>
                          typeof v === "number"
                            ? v.toLocaleString("th-TH")
                            : String(v)
                        }
                      />
                      <Tooltip
                        formatter={(value: number) => [
                          `${value.toLocaleString("th-TH")} บาท`,
                          "",
                        ]}
                        contentStyle={{
                          borderRadius: "12px",
                          borderColor: "#e2e8f0",
                          fontSize: "12px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "12px" }} />
                      {(data?.branches ?? []).map((b, idx) => (
                        <Line
                          key={b.branch_code}
                          type="monotone"
                          dataKey={b.branch_code}
                          name={`สาขา ${b.branch_code}`}
                          stroke={BRANCH_COLORS[idx % BRANCH_COLORS.length]}
                          strokeWidth={2.5}
                          dot={{ r: 3 }}
                          connectNulls
                          isAnimationActive={false}
                        />
                      ))}
                    </LineChart>
                  ) : (
                    <BarChart
                      data={trendChartData}
                      margin={{ top: 10, right: 16, left: 8, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: "#475569" }}
                      />
                      <YAxis
                        tick={{ fontSize: 12, fill: "#475569" }}
                        tickFormatter={(v) =>
                          typeof v === "number"
                            ? v.toLocaleString("th-TH")
                            : String(v)
                        }
                      />
                      <Tooltip
                        formatter={(value: number) => [
                          `${value.toLocaleString("th-TH")} บาท`,
                          "",
                        ]}
                        contentStyle={{
                          borderRadius: "12px",
                          borderColor: "#e2e8f0",
                          fontSize: "12px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "12px" }} />
                      {(data?.branches ?? []).map((b, idx) => (
                        <Bar
                          key={b.branch_code}
                          dataKey={b.branch_code}
                          name={`สาขา ${b.branch_code}`}
                          fill={BRANCH_COLORS[idx % BRANCH_COLORS.length]}
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                      ))}
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Chart 3: Product-by-Product Comparison */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <PackageSearch className="w-5 h-5 text-violet-600" />
                  กราฟที่ 3: เปรียบเทียบยอดสินค้ารายตัว ({activeRow?.name})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  ประจำวันที่ {date} · ผลัด {SHIFT_LABELS[selectedShift]} · หน่วย:{" "}
                  {activeUnit} (เรียงตามเลขสาขาจากน้อยไปมาก)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={selectedRowId}
                  onChange={(e) => setSelectedRowId(e.target.value)}
                  className="text-sm font-semibold border border-slate-300 rounded-xl px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {(data?.availableRows ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.value_count === 2 ? `${r.unit1}/${r.unit2}` : r.unit1})
                    </option>
                  ))}
                </select>

                <select
                  value={selectedShift}
                  onChange={(e) => setSelectedShift(e.target.value as ShiftType)}
                  className="text-sm font-semibold border border-slate-300 rounded-xl px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {ALL_SHIFTS.map((s) => (
                    <option key={s} value={s}>
                      ผลัด: {SHIFT_LABELS[s]}
                    </option>
                  ))}
                </select>

                {activeRow?.value_count === 2 && (
                  <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setProductMetricField("val1")}
                      className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                        productMetricField === "val1"
                          ? "bg-white text-violet-700 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      {activeRow.unit1}
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductMetricField("val2")}
                      className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                        productMetricField === "val2"
                          ? "bg-white text-violet-700 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      {activeRow.unit2}
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="h-[340px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={productChartData}
                  margin={{ top: 10, right: 20, left: 10, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="branch"
                    tick={{ fontSize: 12, fill: "#475569" }}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: "#475569" }}
                    tickFormatter={(v) =>
                      typeof v === "number" ? v.toLocaleString("th-TH") : String(v)
                    }
                  />
                  <Tooltip
                    formatter={(value: number) => [
                      `${value.toLocaleString("th-TH")} ${activeUnit}`,
                      activeRow?.name ?? "",
                    ]}
                    contentStyle={{
                      borderRadius: "12px",
                      borderColor: "#e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                  <Bar
                    dataKey="value"
                    name={`${activeRow?.name ?? ""} (${activeUnit})`}
                    fill="#7c3aed"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={72}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
