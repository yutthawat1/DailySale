"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardCopy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  UploadCloud,
} from "lucide-react";
import {
  ALL_SHIFTS,
  SHIFT_LABELS,
  addDays,
  formatThaiDateShort,
  getBangkokToday,
} from "@/lib/constants";
import {
  buildDailyBranchTableMatrix,
  formatRowUnit,
  formatShiftRowCell,
} from "@/lib/table-format";
import type { SalesEntry, SheetPayload, ShiftType, UserProfile } from "@/lib/types";

interface GoogleSheetWorkspaceProps {
  user: UserProfile;
}

function columnLetter(index: number): string {
  let col = index;
  let result = "";
  while (col >= 0) {
    result = String.fromCharCode((col % 26) + 65) + result;
    col = Math.floor(col / 26) - 1;
  }
  return result;
}

export function GoogleSheetWorkspace({ user }: GoogleSheetWorkspaceProps) {
  const today = useMemo(() => getBangkokToday(), []);
  const minDate = user.role === "fc" ? addDays(today, -29) : undefined;

  const [date, setDate] = useState(today);
  const [shiftFilter, setShiftFilter] = useState<ShiftType | "all">("total");
  const [data, setData] = useState<SheetPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error" | "info";
    text: string;
    url?: string;
  } | null>(null);

  const loadSheet = useCallback(async (targetDate: string) => {
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/sheet?date=${encodeURIComponent(targetDate)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: "error", text: json.error ?? "โหลดข้อมูลตารางไม่สำเร็จ" });
        return;
      }
      setData(json as SheetPayload);
    } catch {
      setNotice({ type: "error", text: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSheet(date);
  }, [date, loadSheet]);

  const entryMap = useMemo(() => {
    const map = new Map<string, SalesEntry>();
    if (!data) return map;
    for (const e of data.entries) {
      map.set(`${e.branch_code}:${e.shift}:${e.row_id}`, e);
    }
    return map;
  }, [data]);

  const submissionSet = useMemo(() => {
    const set = new Set<string>();
    if (!data) return set;
    for (const s of data.submissions) {
      set.add(`${s.branch_code}:${s.shift}`);
    }
    return set;
  }, [data]);

  function buildExportMatrix(activeShift: ShiftType): string[][] {
    if (!data) return [];
    return buildDailyBranchTableMatrix(
      data.branches,
      data.rows,
      entryMap,
      submissionSet,
      activeShift
    );
  }

  function handleExportExcel() {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    for (const shift of ALL_SHIFTS) {
      const matrix = buildExportMatrix(shift);
      const ws = XLSX.utils.aoa_to_sheet(matrix);
      ws["!cols"] = [
        { wch: 24 },
        { wch: 16 },
        ...data.branches.map(() => ({ wch: 18 })),
      ];
      XLSX.utils.book_append_sheet(wb, ws, SHIFT_LABELS[shift]);
    }
    XLSX.writeFile(wb, `DailySale_${data.date}.xlsx`);
    setNotice({
      type: "success",
      text: `ดาวน์โหลดไฟล์ DailySale_${data.date}.xlsx (ครบทั้ง 4 ผลัด รูปแบบเดียวกับตารางหน้าหลัก) แล้ว`,
    });
  }

  function handleExportCsv() {
    if (!data) return;
    const activeShift: ShiftType = shiftFilter === "all" ? "total" : shiftFilter;
    const matrix = buildExportMatrix(activeShift);
    const csv = matrix
      .map((line) =>
        line
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `DailySale_${data.date}_${activeShift}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({
      type: "success",
      text: `ดาวน์โหลดไฟล์ CSV (${SHIFT_LABELS[activeShift]}) แล้ว`,
    });
  }

  async function handleCopyTSV() {
    if (!data) return;
    const activeShift: ShiftType = shiftFilter === "all" ? "total" : shiftFilter;
    const matrix = buildExportMatrix(activeShift);
    const tsv = matrix.map((line) => line.join("\t")).join("\n");
    try {
      await navigator.clipboard.writeText(tsv);
      setNotice({
        type: "success",
        text: `คัดลอกตารางผลัด "${SHIFT_LABELS[activeShift]}" แล้ว — กด Ctrl+V วางลง Google Sheets ได้ทันที`,
      });
    } catch {
      setNotice({
        type: "error",
        text: "ไม่สามารถคัดลอกลงคลิปบอร์ดได้ กรุณาใช้ปุ่มดาวน์โหลด Excel หรือ CSV แทน",
      });
    }
  }

  async function handleSyncGoogleSheet() {
    if (!data) return;
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/sheet/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: data.date }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ type: "info", text: json.error ?? "ยังไม่พร้อมซิงค์อัตโนมัติ" });
        return;
      }
      setNotice({
        type: "success",
        text: `ซิงค์ข้อมูลวันที่ ${data.date} ไปยัง Google Sheets สำเร็จแล้ว`,
        url: json.spreadsheetUrl,
      });
    } catch {
      setNotice({ type: "error", text: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้" });
    } finally {
      setSyncing(false);
    }
  }

  const shiftsToRender: ShiftType[] =
    shiftFilter === "all" ? ALL_SHIFTS : [shiftFilter];

  return (
    <div className="space-y-5">
      {/* Top Toolbar (Google Sheets feel) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                มุมมองตารางรายวัน (Google Sheet)
              </h1>
              <p className="text-xs text-slate-500">
                เรียงคอลัมน์ตามเลขสาขาจากน้อยไปมาก ·{" "}
                {user.role === "fc"
                  ? "สิทธิ FC ดูย้อนหลังได้ 1 เดือน (30 วัน)"
                  : "สิทธิ Admin ดูย้อนหลังได้ไม่จำกัด"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <Calendar className="w-4 h-4 text-slate-500" />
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

            <button
              type="button"
              onClick={() => loadSheet(date)}
              className="p-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="รีเฟรช"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={handleCopyTSV}
              disabled={!data}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <ClipboardCopy className="w-3.5 h-3.5" />
              คัดลอกวาง Google Sheets
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!data}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              ดาวน์โหลด Excel (.xlsx)
            </button>

            <button
              type="button"
              onClick={handleSyncGoogleSheet}
              disabled={!data || syncing}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50"
            >
              {syncing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UploadCloud className="w-3.5 h-3.5" />
              )}
              ซิงค์ Google Sheets
            </button>
          </div>
        </div>

        {/* Quick 30-day date strip */}
        {data && (
          <div className="pt-3 border-t border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500 mb-2">
              เลือกวันที่ย้อนหลัง (1 เดือนล่าสุด):
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {data.availableDates.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDate(d)}
                  className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    d === date
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700"
                  }`}
                >
                  {d === today ? "วันนี้" : formatThaiDateShort(d)}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Shift Tabs (Sheet tabs) */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          {(["total", "morning", "afternoon", "night", "all"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setShiftFilter(tab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                shiftFilter === tab
                  ? "bg-emerald-50 text-emerald-800 border-emerald-400"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {tab === "all" ? "แสดงครบทั้ง 4 ผลัด" : `แท็บ: ${SHIFT_LABELS[tab]}`}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-sm ${
            notice.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : notice.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : "bg-sky-50 border-sky-200 text-sky-800"
          }`}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="flex-1">
            <span>{notice.text}</span>
            {notice.url && (
              <a
                href={notice.url}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-2 inline-flex items-center gap-1 font-semibold underline"
              >
                เปิด Google Sheet
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Spreadsheet Grid */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 py-20 flex items-center justify-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
          กำลังโหลดตารางยอดขาย...
        </div>
      ) : (
        <div className="space-y-6">
          {shiftsToRender.map((activeShift) => (
            <div
              key={activeShift}
              className="bg-white rounded-2xl border border-slate-300 shadow-xs overflow-hidden"
            >
              <div className="bg-[#f8fafc] border-b border-slate-300 px-4 py-2.5 flex items-center justify-between">
                <div className="text-sm font-bold text-slate-800">
                  วันที่ {data?.date} — ผลัด: {SHIFT_LABELS[activeShift]}
                  {activeShift === "total" ? " (SUM รวมทั้งวัน)" : ""}
                </div>
                <div className="text-[11px] text-slate-500 font-mono">
                  {data?.branches.length ?? 0} สาขา · {data?.rows.length ?? 0} รายการสินค้า
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse sheet-grid bg-white">
                  <thead>
                    {/* Column letter header (Google Sheets A, B, C...) */}
                    <tr className="bg-slate-100 text-slate-500 text-[11px] font-mono">
                      <th className="py-1 px-2 w-10 text-center bg-slate-200/70"></th>
                      <th className="py-1 px-3 text-center">A</th>
                      <th className="py-1 px-2 text-center">B</th>
                      {(data?.branches ?? []).map((_, i) => (
                        <th key={i} className="py-1 px-3 text-center">
                          {columnLetter(i + 2)}
                        </th>
                      ))}
                    </tr>
                    <tr className="bg-emerald-700 text-white">
                      <th className="py-2 px-2 text-center bg-slate-200 text-slate-600 font-mono">
                        1
                      </th>
                      <th className="py-2 px-3 text-left font-semibold min-w-[210px]">
                        รายการสินค้า
                      </th>
                      <th className="py-2 px-2 text-center font-semibold min-w-[80px]">
                        หน่วย
                      </th>
                      {(data?.branches ?? []).map((b) => {
                        const saved =
                          submissionSet.has(`${b.branch_code}:${activeShift}`) ||
                          (activeShift === "total" &&
                            submissionSet.has(`${b.branch_code}:night`));
                        return (
                          <th
                            key={b.branch_code}
                            className="py-2 px-3 text-right font-semibold min-w-[125px]"
                          >
                            <div>สาขา {b.branch_code}</div>
                            <div className="text-[10px] font-normal text-emerald-100">
                              {saved ? "✓ บันทึกแล้ว" : "NULL/ยังไม่บันทึก"}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.rows ?? []).map((row, rowIdx) => (
                      <tr
                        key={row.id}
                        className={`hover:bg-sky-50/60 ${
                          row.is_fixed ? "bg-white" : "bg-amber-50/30"
                        }`}
                      >
                        <td className="py-1.5 px-2 text-center bg-slate-100 text-slate-500 font-mono text-[11px]">
                          {rowIdx + 2}
                        </td>
                        <td className="py-1.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          {row.name}
                        </td>
                        <td className="py-1.5 px-2 text-center text-slate-500 whitespace-nowrap">
                          {formatRowUnit(row)}
                        </td>
                        {(data?.branches ?? []).map((b) => {
                          const display = formatShiftRowCell(
                            entryMap,
                            submissionSet,
                            b.branch_code,
                            activeShift,
                            row
                          );
                          const isNullOnly = display === "—" || display === "— / —";
                          return (
                            <td
                              key={b.branch_code}
                              className={`py-1.5 px-3 text-right tabular-nums whitespace-nowrap ${
                                isNullOnly
                                  ? "text-slate-400"
                                  : activeShift === "total"
                                    ? "font-semibold text-emerald-900"
                                    : "text-slate-800"
                              }`}
                            >
                              {display}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
