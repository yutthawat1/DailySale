"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Edit3,
  Info,
  Loader2,
  Lock,
  Moon,
  Plus,
  Save,
  Sun,
  Sunset,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import {
  ALL_SHIFTS,
  EDITABLE_SHIFTS,
  SHIFT_LABELS,
  formatThaiDateFull,
  getBangkokToday,
  parseNullableNumber,
} from "@/lib/constants";
import {
  getClientCache,
  invalidateClientCache,
  setClientCache,
} from "@/lib/client-cache";
import { formatRowUnit, formatShiftRowCell } from "@/lib/table-format";
import { DailyEntryFormSkeleton } from "@/components/Skeletons";
import type {
  DailySalesPayload,
  EditableShiftType,
  ProductRow,
  SalesEntry,
  ShiftSubmission,
  ShiftType,
  UserProfile,
} from "@/lib/types";

interface DailySalesWorkspaceProps {
  user: UserProfile;
  initialDate?: string;
  initialData?: DailySalesPayload;
}

interface DailySummaryTableProps {
  date: string;
  userRole: UserProfile["role"];
  data: DailySalesPayload | null;
  selectedBranch: string;
  tableViewMode: "branch_shifts" | "all_branches";
  setTableViewMode: (mode: "branch_shifts" | "all_branches") => void;
  tableShiftFilter: ShiftType;
  setTableShiftFilter: (shift: ShiftType) => void;
  submissionMap: Map<string, ShiftSubmission>;
  submissionSet: Set<string>;
  entryMap: Map<string, SalesEntry>;
}

const DailySummaryTable = React.memo(function DailySummaryTable({
  date,
  userRole,
  data,
  selectedBranch,
  tableViewMode,
  setTableViewMode,
  tableShiftFilter,
  setTableShiftFilter,
  submissionMap,
  submissionSet,
  entryMap,
}: DailySummaryTableProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Table2 className="w-5 h-5 text-emerald-600" />
            ตารางยอดขายประจำวันที่ {date}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            คอลัมน์เรียงตามเลขสาขาจากน้อยไปมาก · ค่า &ldquo;—&rdquo; หมายถึง ยังไม่กรอก
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-white border border-slate-300 inline-block" />
              แถวมาตรฐาน (ลบไม่ได้)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-amber-50 border border-amber-300 inline-block" />
              แถวเพิ่มเติม (แก้ไข/ลบแถวได้)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userRole !== "user" && (
            <div className="flex bg-slate-100 p-0.5 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setTableViewMode("all_branches")}
                className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                  tableViewMode === "all_branches"
                    ? "bg-white text-emerald-700 shadow-xs"
                    : "text-slate-600"
                }`}
              >
                เปรียบเทียบทุกสาขา
              </button>
              <button
                type="button"
                onClick={() => setTableViewMode("branch_shifts")}
                className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer ${
                  tableViewMode === "branch_shifts"
                    ? "bg-white text-emerald-700 shadow-xs"
                    : "text-slate-600"
                }`}
              >
                4 ผลัดสาขา {selectedBranch}
              </button>
            </div>
          )}

          {tableViewMode === "all_branches" && userRole !== "user" && (
            <select
              value={tableShiftFilter}
              onChange={(e) => setTableShiftFilter(e.target.value as ShiftType)}
              className="text-xs font-semibold border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none cursor-pointer"
            >
              {ALL_SHIFTS.map((s) => (
                <option key={s} value={s}>
                  ผลัด: {SHIFT_LABELS[s]}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        {tableViewMode === "all_branches" && userRole !== "user" ? (
          <table className="w-full text-xs sheet-grid">
            <thead>
              <tr className="bg-emerald-700 text-white">
                <th className="py-2.5 px-3 text-left font-semibold min-w-[130px] sm:min-w-[165px] sticky-col bg-emerald-700 whitespace-nowrap">
                  รายการสินค้า
                </th>
                <th className="py-2.5 px-2 text-center font-semibold min-w-[85px] bg-emerald-700 relative z-10 whitespace-nowrap">
                  หน่วย
                </th>
                {(data?.branches ?? []).map((branch) => {
                  const isSubmitted =
                    submissionMap.has(
                      `${branch.branch_code}:${tableShiftFilter}`
                    ) ||
                    (tableShiftFilter === "total" &&
                      submissionMap.has(`${branch.branch_code}:night`));
                  return (
                    <th
                      key={branch.branch_code}
                      className="py-2.5 px-3 text-right font-semibold min-w-[125px] bg-emerald-700 relative z-10 whitespace-nowrap"
                    >
                      <div>สาขา {branch.branch_code}</div>
                      <div className="text-[10px] font-normal text-emerald-100">
                        {isSubmitted ? "✓ บันทึกแล้ว" : "ยังไม่ครบ/ว่าง"}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {(data?.rows ?? []).map((row) => (
                <tr
                  key={row.id}
                  className={
                    row.is_fixed
                      ? "bg-white hover:bg-emerald-50/40"
                      : "bg-amber-50 hover:bg-amber-100/60"
                  }
                >
                  <td
                    className={`py-2 px-3 font-semibold text-slate-900 sticky-col whitespace-nowrap ${
                      row.is_fixed ? "bg-white" : "bg-amber-50"
                    }`}
                  >
                    {row.name}
                  </td>
                  <td
                    className={`py-2 px-2 text-center whitespace-nowrap ${
                      row.is_fixed ? "text-slate-500" : "text-amber-900/80"
                    }`}
                  >
                    {formatRowUnit(row)}
                  </td>
                  {(data?.branches ?? []).map((branch) => (
                    <td
                      key={branch.branch_code}
                      className="py-2 px-3 text-right tabular-nums text-slate-800 whitespace-nowrap"
                    >
                      {formatShiftRowCell(
                        entryMap,
                        submissionSet,
                        branch.branch_code,
                        tableShiftFilter,
                        row
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-xs sheet-grid">
            <thead>
              <tr className="bg-emerald-700 text-white">
                <th className="py-2.5 px-3 text-left font-semibold min-w-[140px] sm:min-w-[170px] sticky-col bg-emerald-700 whitespace-nowrap">
                  รายการสินค้า (สาขา {selectedBranch})
                </th>
                <th className="py-2.5 px-2 text-center font-semibold min-w-[90px] bg-emerald-700 relative z-10 whitespace-nowrap">
                  หน่วย
                </th>
                {ALL_SHIFTS.map((s) => (
                  <th
                    key={s}
                    className={`py-2.5 px-3 text-right font-semibold min-w-[125px] relative z-10 whitespace-nowrap ${
                      s === "total" ? "bg-emerald-800" : "bg-emerald-700"
                    }`}
                  >
                    {SHIFT_LABELS[s]}
                    {s === "total" ? " (SUM)" : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(data?.rows ?? []).map((row) => (
                <tr
                  key={row.id}
                  className={
                    row.is_fixed
                      ? "bg-white hover:bg-emerald-50/40"
                      : "bg-amber-50 hover:bg-amber-100/60"
                  }
                >
                  <td
                    className={`py-2 px-3 font-semibold text-slate-900 sticky-col whitespace-nowrap ${
                      row.is_fixed ? "bg-white" : "bg-amber-50"
                    }`}
                  >
                    {row.name}
                  </td>
                  <td
                    className={`py-2 px-2 text-center whitespace-nowrap ${
                      row.is_fixed ? "text-slate-500" : "text-amber-900/80"
                    }`}
                  >
                    {formatRowUnit(row)}
                  </td>
                  {ALL_SHIFTS.map((s) => (
                    <td
                      key={s}
                      className={`py-2 px-3 text-right tabular-nums whitespace-nowrap ${
                        s === "total"
                          ? row.is_fixed
                            ? "font-bold text-emerald-900 bg-emerald-50/60"
                            : "font-bold text-emerald-950 bg-amber-100/70"
                          : "text-slate-800"
                      }`}
                    >
                      {formatShiftRowCell(
                        entryMap,
                        submissionSet,
                        selectedBranch,
                        s,
                        row
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
});

type DraftValues = Record<string, { val1: string; val2: string }>;

const SHIFT_ICONS: Record<EditableShiftType, React.ReactNode> = {
  morning: <Sun className="w-4 h-4" />,
  afternoon: <Sunset className="w-4 h-4" />,
  night: <Moon className="w-4 h-4" />,
};

export function DailySalesWorkspace({
  user,
  initialDate,
  initialData,
}: DailySalesWorkspaceProps) {
  const isBranchLocked = user.role === "user" || user.role === "mg";
  const [date, setDate] = useState<string>(
    () => initialDate ?? initialData?.date ?? getBangkokToday()
  );
  const [selectedBranch, setSelectedBranch] = useState<string>(() => {
    if (isBranchLocked) return user.branch_code ?? "";
    return initialData?.branches[0]?.branch_code ?? user.branch_code ?? "";
  });
  const [selectedShift, setSelectedShift] =
    useState<EditableShiftType>("morning");
  const [tableViewMode, setTableViewMode] = useState<
    "branch_shifts" | "all_branches"
  >(user.role === "user" ? "branch_shifts" : "all_branches");
  const [tableShiftFilter, setTableShiftFilter] = useState<ShiftType>("total");

  const [data, setData] = useState<DailySalesPayload | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<DraftValues>({});
  const [banner, setBanner] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const skipInitialFetch = useRef(Boolean(initialData));

  // Add / Edit custom row modal
  const [showRowModal, setShowRowModal] = useState(false);
  const [editingRow, setEditingRow] = useState<ProductRow | null>(null);
  const [rowFormName, setRowFormName] = useState("");
  const [rowFormUseSet, setRowFormUseSet] = useState(true);
  const [rowFormUseBaht, setRowFormUseBaht] = useState(false);
  const [rowFormCarryOver, setRowFormCarryOver] = useState(true);
  const [savingRow, setSavingRow] = useState(false);

  const loadDailyData = useCallback(
    async (targetDate: string, forceRefresh = false) => {
      const cacheKey = `daily:${user.id}:${targetDate}`;
      if (!forceRefresh) {
        const cached = getClientCache<DailySalesPayload>(cacheKey, 30_000);
        if (cached) {
          setData(cached);
          setLoading(false);
          setSelectedBranch((prev) => {
            if (isBranchLocked) return user.branch_code ?? "";
            if (prev && cached.branches.some((b) => b.branch_code === prev)) {
              return prev;
            }
            return cached.branches[0]?.branch_code ?? user.branch_code ?? "";
          });
        } else {
          setLoading(true);
        }
      }
      try {
        const res = await fetch(
          `/api/sales/daily?date=${encodeURIComponent(targetDate)}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (!res.ok) {
          setBanner({ type: "error", text: json.error ?? "โหลดข้อมูลไม่สำเร็จ" });
          return;
        }
        const payload = json as DailySalesPayload;
        setClientCache(cacheKey, payload);
        setData(payload);

        setSelectedBranch((prev) => {
          if (isBranchLocked) return user.branch_code ?? "";
          if (prev && payload.branches.some((b) => b.branch_code === prev)) {
            return prev;
          }
          return payload.branches[0]?.branch_code ?? user.branch_code ?? "";
        });
      } catch {
        setBanner({ type: "error", text: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้" });
      } finally {
        setLoading(false);
      }
    },
    [isBranchLocked, user.branch_code, user.id]
  );

  useEffect(() => {
    if (initialData) {
      setClientCache(`daily:${user.id}:${initialData.date}`, initialData);
    }
  }, [initialData, user.id]);

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    loadDailyData(date);
  }, [date, loadDailyData]);

  // Fast lookups
  const submissionMap = useMemo(() => {
    const map = new Map<string, ShiftSubmission>();
    if (!data) return map;
    for (const s of data.submissions) {
      map.set(`${s.branch_code}:${s.shift}`, s);
    }
    return map;
  }, [data]);

  const entryMap = useMemo(() => {
    const map = new Map<string, SalesEntry>();
    if (!data) return map;
    for (const e of data.entries) {
      map.set(`${e.branch_code}:${e.shift}:${e.row_id}`, e);
    }
    return map;
  }, [data]);

  const currentSubmission = useMemo(
    () => submissionMap.get(`${selectedBranch}:${selectedShift}`) ?? null,
    [submissionMap, selectedBranch, selectedShift]
  );

  const isLocked = Boolean(currentSubmission) && !isEditing;

  // Sync draft whenever date / branch / shift / data changes
  useEffect(() => {
    if (!data) return;
    const nextDraft: DraftValues = {};
    for (const row of data.rows) {
      const e = entryMap.get(`${selectedBranch}:${selectedShift}:${row.id}`);
      nextDraft[row.id] = {
        val1: e?.val1 !== null && e?.val1 !== undefined ? String(e.val1) : "",
        val2: e?.val2 !== null && e?.val2 !== undefined ? String(e.val2) : "",
      };
    }
    setDraft(nextDraft);
    setIsEditing(false);
  }, [data, selectedBranch, selectedShift, entryMap]);

  function handleDraftChange(
    rowId: string,
    field: "val1" | "val2",
    value: string
  ) {
    setDraft((prev) => ({
      ...prev,
      [rowId]: {
        val1: prev[rowId]?.val1 ?? "",
        val2: prev[rowId]?.val2 ?? "",
        [field]: value,
      },
    }));
  }

  async function handleSaveShift(isUpdateMode: boolean) {
    if (!data || !selectedBranch) return;
    setSaving(true);
    setBanner(null);

    try {
      const entries = data.rows.map((row) => ({
        row_id: row.id,
        val1: parseNullableNumber(draft[row.id]?.val1 ?? ""),
        val2:
          row.value_count === 2
            ? parseNullableNumber(draft[row.id]?.val2 ?? "")
            : null,
      }));

      const res = await fetch(
        isUpdateMode ? "/api/sales/update" : "/api/sales/submit",
        {
          method: isUpdateMode ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sale_date: date,
            branch_code: selectedBranch,
            shift: selectedShift,
            entries,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: json.error ?? "บันทึกข้อมูลไม่สำเร็จ" });
        return;
      }

      const extraMsg = json.totalSubmission
        ? " และคำนวณยอดรวมทั้งวัน (SUM) อัตโนมัติแล้ว"
        : "";
      setBanner({
        type: "success",
        text: isUpdateMode
          ? `แก้ไขข้อมูลสาขา ${selectedBranch} ผลัด${SHIFT_LABELS[selectedShift]} เรียบร้อยแล้ว${extraMsg}`
          : `บันทึกยอดขายสาขา ${selectedBranch} ผลัด${SHIFT_LABELS[selectedShift]} เรียบร้อยแล้ว${extraMsg}`,
      });
      setIsEditing(false);
      invalidateClientCache("daily:");
      invalidateClientCache("charts:");
      invalidateClientCache("sheet:");
      await loadDailyData(date, true);
    } catch {
      setBanner({ type: "error", text: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้" });
    } finally {
      setSaving(false);
    }
  }

  function openAddRowModal() {
    setEditingRow(null);
    setRowFormName("");
    setRowFormUseSet(true);
    setRowFormUseBaht(false);
    setRowFormCarryOver(true);
    setShowRowModal(true);
  }

  function openEditRowModal(row: ProductRow) {
    const units = [row.unit1, row.unit2].filter(Boolean);
    setEditingRow(row);
    setRowFormName(row.name);
    setRowFormUseSet(units.includes("ชุด"));
    setRowFormUseBaht(units.includes("บาท"));
    setRowFormCarryOver(row.carry_over);
    setShowRowModal(true);
  }

  async function handleSaveCustomRow(e: React.FormEvent) {
    e.preventDefault();
    if (!rowFormName.trim()) return;
    if (!rowFormUseSet && !rowFormUseBaht) {
      setBanner({
        type: "error",
        text: "กรุณาเลือกหน่วยอย่างน้อย 1 รูปแบบ (ชุด หรือ บาท)",
      });
      return;
    }
    setSavingRow(true);
    setBanner(null);
    try {
      const isEdit = Boolean(editingRow);
      const res = await fetch(
        isEdit ? `/api/rows/${encodeURIComponent(editingRow!.id)}` : "/api/rows",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            isEdit
              ? {
                  name: rowFormName.trim(),
                  use_set: rowFormUseSet,
                  use_baht: rowFormUseBaht,
                  carry_over: rowFormCarryOver,
                }
              : {
                  name: rowFormName.trim(),
                  sale_date: date,
                  use_set: rowFormUseSet,
                  use_baht: rowFormUseBaht,
                  carry_over: rowFormCarryOver,
                }
          ),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: json.error ?? (isEdit ? "แก้ไขแถวไม่สำเร็จ" : "เพิ่มแถวไม่สำเร็จ"),
        });
        return;
      }
      setEditingRow(null);
      setRowFormName("");
      setRowFormUseSet(true);
      setRowFormUseBaht(false);
      setRowFormCarryOver(true);
      setShowRowModal(false);
      setBanner({
        type: "success",
        text: isEdit
          ? `แก้ไขรูปแบบแถว "${json.row.name}" แล้ว`
          : `เพิ่มสินค้า "${json.row.name}" แล้ว (ทุกสาขาสามารถกรอกข้อมูลแยกของตนเองได้)`,
      });
      invalidateClientCache("daily:");
      invalidateClientCache("charts:");
      invalidateClientCache("sheet:");
      await loadDailyData(date, true);
    } catch {
      setBanner({ type: "error", text: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้" });
    } finally {
      setSavingRow(false);
    }
  }

  async function handleDeleteRow(row: ProductRow) {
    const confirmed = window.confirm(
      `ต้องการลบแถว "${row.name}" ออกจากวันที่ ${date} ใช่หรือไม่?\n\nหมายเหตุ: ข้อมูลของวันก่อนหน้าจะไม่หาย`
    );
    if (!confirmed) return;

    setBanner(null);
    try {
      const res = await fetch(
        `/api/rows/${encodeURIComponent(row.id)}?date=${encodeURIComponent(date)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: json.error ?? "ลบแถวไม่สำเร็จ" });
        return;
      }
      setBanner({
        type: "info",
        text: `ลบแถว "${row.name}" จากวันที่ ${date} แล้ว (ข้อมูลวันก่อนหน้ายังอยู่ครบ)`,
      });
      invalidateClientCache("daily:");
      invalidateClientCache("charts:");
      invalidateClientCache("sheet:");
      await loadDailyData(date, true);
    } catch {
      setBanner({ type: "error", text: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้" });
    }
  }

  const submissionSet = useMemo(() => {
    const set = new Set<string>();
    if (!data) return set;
    for (const s of data.submissions) {
      set.add(`${s.branch_code}:${s.shift}`);
    }
    return set;
  }, [data]);

  const fixedRows = useMemo(
    () => data?.rows.filter((r) => r.is_fixed) ?? [],
    [data?.rows]
  );
  const customRows = useMemo(
    () => data?.rows.filter((r) => !r.is_fixed) ?? [],
    [data?.rows]
  );

  const totalAutoReady = submissionMap.has(`${selectedBranch}:total`);

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              บันทึกยอดขายรายวัน
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {formatThaiDateFull(date)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Date Picker */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <Calendar className="w-4 h-4 text-slate-500" />
              <label className="text-xs font-medium text-slate-600">วันที่</label>
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  if (e.target.value) setDate(e.target.value);
                }}
                className="bg-transparent text-sm font-semibold text-slate-900 focus:outline-none"
              />
            </div>

            {/* Branch selector */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <label className="text-xs font-medium text-slate-600">สาขา</label>
              {isBranchLocked ? (
                <span className="text-sm font-semibold text-emerald-700">
                  {user.branch_code ?? "ไม่ได้ระบุ"}
                </span>
              ) : (
                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  className="bg-transparent text-sm font-semibold text-slate-900 focus:outline-none cursor-pointer"
                >
                  {(data?.branches ?? []).map((b) => (
                    <option key={b.branch_code} value={b.branch_code}>
                      {b.branch_code} — {b.branch_name}
                    </option>
                  ))}
                </select>
              )}
            </div>

          </div>
        </div>

        {/* Shift selector pills */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-semibold text-slate-500 mr-1">
            เลือกผลัด:
          </span>
          {EDITABLE_SHIFTS.map((shift) => {
            const sub = submissionMap.get(`${selectedBranch}:${shift}`);
            const active = selectedShift === shift;
            return (
              <button
                key={shift}
                type="button"
                onClick={() => {
                  setSelectedShift(shift);
                  setBanner(null);
                }}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-all cursor-pointer ${
                  active
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {SHIFT_ICONS[shift]}
                <span>ผลัด{SHIFT_LABELS[shift]}</span>
                {sub ? (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-emerald-100 text-emerald-700"
                    }`}
                  >
                    ✓ บันทึกแล้ว
                  </span>
                ) : (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                      active
                        ? "bg-amber-300/30 text-amber-50"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    ยังไม่บันทึก
                  </span>
                )}
              </button>
            );
          })}

          {totalAutoReady && (
            <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 px-3 py-1.5 rounded-full">
              <CheckCircle2 className="w-3.5 h-3.5" />
              คำนวณ &ldquo;รวมทั้งวัน&rdquo; (SUM) แล้ว
            </span>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-sm ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : banner.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : "bg-sky-50 border-sky-200 text-sky-800"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : banner.type === "error" ? (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Entry Form Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              กรอกข้อมูลสาขา {selectedBranch || "—"} · ผลัด{SHIFT_LABELS[selectedShift]}
              {currentSubmission && !isEditing && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                  <Lock className="w-3 h-3" />
                  บันทึกแล้ว (ไม่สามารถบันทึกซ้ำได้)
                </span>
              )}
              {isEditing && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                  <Edit3 className="w-3 h-3" />
                  โหมดแก้ไข
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ช่องว่างจะถูกบันทึกเป็น &ldquo;ยังไม่กรอก&rdquo; หากต้องการบันทึกเป็นศูนย์กรุณาพิมพ์เลข 0
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddRowModal}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-sm font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              เพิ่มแถวสินค้า
            </button>
            {currentSubmission && !isEditing && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
                แก้ไขข้อมูล
              </button>
            )}
            {currentSubmission && isEditing && (
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  if (data) {
                    const next: DraftValues = {};
                    for (const r of data.rows) {
                      const e = entryMap.get(
                        `${selectedBranch}:${selectedShift}:${r.id}`
                      );
                      next[r.id] = {
                        val1:
                          e?.val1 !== null && e?.val1 !== undefined
                            ? String(e.val1)
                            : "",
                        val2:
                          e?.val2 !== null && e?.val2 !== undefined
                            ? String(e.val2)
                            : "",
                      };
                    }
                    setDraft(next);
                  }
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-sm font-medium cursor-pointer"
              >
                ยกเลิกการแก้ไข
              </button>
            )}
          </div>
        </div>

        {selectedShift === "night" && !currentSubmission && (
          <div className="mx-5 mt-4 flex items-center gap-2 bg-indigo-50 border border-indigo-200 text-indigo-800 rounded-xl px-3.5 py-2.5 text-xs font-medium">
            <Moon className="w-4 h-4 shrink-0" />
            <span>
              เมื่อกดบันทึกผลัด <strong>ดึก</strong> ระบบจะคำนวณผลรวม (SUM) ของผลัด{" "}
              <strong>เช้า + บ่าย + ดึก</strong> เป็นแถว{" "}
              <strong>รวมทั้งวัน</strong> ให้โดยอัตโนมัติ
            </span>
          </div>
        )}

        {loading ? (
          <DailyEntryFormSkeleton />
        ) : (
          <div className="p-4 sm:p-5">
            {/* Mobile Card Layout (prevents narrow table columns from clipping typed numbers) */}
            <div className="md:hidden space-y-3">
              {fixedRows.map((row, idx) => (
                <div
                  key={row.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-mono text-slate-400 shrink-0">
                        {idx + 1}.
                      </span>
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        {row.name}
                      </span>
                    </div>
                    <span
                      className="inline-flex items-center justify-center text-slate-500 bg-slate-100 p-1.5 rounded-full shrink-0"
                      title="แถวมาตรฐานไม่สามารถลบได้"
                      aria-label="แถวมาตรฐานไม่สามารถลบได้"
                    >
                      <Lock className="w-3.5 h-3.5" />
                    </span>
                  </div>

                  <div
                    className={
                      row.value_count === 2
                        ? "grid grid-cols-2 gap-2.5"
                        : "grid grid-cols-1"
                    }
                  >
                    <div
                      className={`flex items-center rounded-lg border overflow-hidden ${
                        isLocked
                          ? "border-slate-200 bg-slate-100"
                          : "border-slate-300 bg-white focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500"
                      }`}
                    >
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        disabled={isLocked}
                        placeholder="ยังไม่กรอก"
                        aria-label={`${row.name} (${row.unit1})`}
                        value={draft[row.id]?.val1 ?? ""}
                        onChange={(e) =>
                          handleDraftChange(row.id, "val1", e.target.value)
                        }
                        className="min-w-0 flex-1 w-full bg-transparent px-3 py-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 tabular-nums text-right focus:outline-none disabled:text-slate-700"
                      />
                      <span className="shrink-0 px-2.5 py-2.5 text-xs font-medium text-slate-600 bg-slate-50 border-l border-slate-200 select-none">
                        {row.unit1}
                      </span>
                    </div>

                    {row.value_count === 2 && (
                      <div
                        className={`flex items-center rounded-lg border overflow-hidden ${
                          isLocked
                            ? "border-slate-200 bg-slate-100"
                            : "border-slate-300 bg-white focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500"
                        }`}
                      >
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          disabled={isLocked}
                          placeholder="ยังไม่กรอก"
                          aria-label={`${row.name} (${row.unit2})`}
                          value={draft[row.id]?.val2 ?? ""}
                          onChange={(e) =>
                            handleDraftChange(row.id, "val2", e.target.value)
                          }
                          className="min-w-0 flex-1 w-full bg-transparent px-3 py-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 tabular-nums text-right focus:outline-none disabled:text-slate-700"
                        />
                        <span className="shrink-0 px-2.5 py-2.5 text-xs font-medium text-slate-600 bg-slate-50 border-l border-slate-200 select-none">
                          {row.unit2}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {customRows.length > 0 && (
                <div className="rounded-xl bg-amber-100/80 border border-amber-200 px-3.5 py-2 text-xs font-semibold text-amber-900">
                  รายการสินค้าเพิ่มเติม (เพิ่ม/แก้ไข/ลบได้ · หน่วย: ชุด / บาท)
                </div>
              )}

              {customRows.map((row, idx) => (
                <div
                  key={row.id}
                  className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono text-amber-700/80 shrink-0">
                          {fixedRows.length + idx + 1}.
                        </span>
                        <span className="font-semibold text-sm text-slate-900">
                          {row.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-amber-800/80 mt-0.5 pl-5">
                        {row.carry_over
                          ? "เก็บไว้สำหรับวันถัดไป"
                          : "เฉพาะวันนี้เท่านั้น"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditRowModal(row)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:bg-amber-200/60 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                        title="แก้ไขรูปแบบแถวสินค้า"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        แก้ไข
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(row)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:bg-rose-50 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                        title="ลบแถวนี้ออกจากวันนี้ (วันก่อนหน้าจะไม่หาย)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        ลบ
                      </button>
                    </div>
                  </div>

                  <div
                    className={
                      row.value_count === 2
                        ? "grid grid-cols-2 gap-2.5"
                        : "grid grid-cols-1"
                    }
                  >
                    <div
                      className={`flex items-center rounded-lg border overflow-hidden ${
                        isLocked
                          ? "border-slate-200 bg-slate-100"
                          : "border-amber-300 bg-white focus-within:ring-2 focus-within:ring-amber-400 focus-within:border-amber-400"
                      }`}
                    >
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        disabled={isLocked}
                        placeholder="ยังไม่กรอก"
                        aria-label={`${row.name} (${row.unit1})`}
                        value={draft[row.id]?.val1 ?? ""}
                        onChange={(e) =>
                          handleDraftChange(row.id, "val1", e.target.value)
                        }
                        className="min-w-0 flex-1 w-full bg-transparent px-3 py-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 tabular-nums text-right focus:outline-none disabled:text-slate-700"
                      />
                      <span className="shrink-0 px-2.5 py-2.5 text-xs font-medium text-slate-600 bg-slate-50 border-l border-slate-200 select-none">
                        {row.unit1}
                      </span>
                    </div>

                    {row.value_count === 2 && (
                      <div
                        className={`flex items-center rounded-lg border overflow-hidden ${
                          isLocked
                            ? "border-slate-200 bg-slate-100"
                            : "border-amber-300 bg-white focus-within:ring-2 focus-within:ring-amber-400 focus-within:border-amber-400"
                        }`}
                      >
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          disabled={isLocked}
                          placeholder="ยังไม่กรอก"
                          aria-label={`${row.name} (${row.unit2})`}
                          value={draft[row.id]?.val2 ?? ""}
                          onChange={(e) =>
                            handleDraftChange(row.id, "val2", e.target.value)
                          }
                          className="min-w-0 flex-1 w-full bg-transparent px-3 py-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 tabular-nums text-right focus:outline-none disabled:text-slate-700"
                        />
                        <span className="shrink-0 px-2.5 py-2.5 text-xs font-medium text-slate-600 bg-slate-50 border-l border-slate-200 select-none">
                          {row.unit2}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table Layout */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 text-xs uppercase">
                    <th className="py-2.5 px-3 text-left font-semibold w-10">#</th>
                    <th className="py-2.5 px-3 text-left font-semibold min-w-[160px]">
                      รายการสินค้า
                    </th>
                    <th className="py-2.5 px-3 text-left font-semibold min-w-[190px] w-56">
                      ค่าที่ 1
                    </th>
                    <th className="py-2.5 px-3 text-left font-semibold min-w-[190px] w-56">
                      ค่าที่ 2 (ถ้ามี)
                    </th>
                    <th className="py-2.5 px-3 text-center font-semibold w-36">
                      สถานะแถว
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fixedRows.map((row, idx) => (
                    <tr
                      key={row.id}
                      className="bg-white hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-2.5 px-3 text-slate-400 tabular-nums text-xs">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {row.name}
                      </td>
                      <td className="py-2.5 px-3">
                        <div
                          className={`flex items-center rounded-lg border overflow-hidden ${
                            isLocked
                              ? "border-slate-200 bg-slate-100"
                              : "border-slate-300 bg-white focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500"
                          }`}
                        >
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            disabled={isLocked}
                            placeholder="ยังไม่กรอก"
                            value={draft[row.id]?.val1 ?? ""}
                            onChange={(e) =>
                              handleDraftChange(row.id, "val1", e.target.value)
                            }
                            className="min-w-0 flex-1 w-full bg-transparent px-3 py-1.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 tabular-nums text-right focus:outline-none disabled:text-slate-700"
                          />
                          <span className="shrink-0 px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-slate-50 border-l border-slate-200 select-none">
                            {row.unit1}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        {row.value_count === 2 ? (
                          <div
                            className={`flex items-center rounded-lg border overflow-hidden ${
                              isLocked
                                ? "border-slate-200 bg-slate-100"
                                : "border-slate-300 bg-white focus-within:ring-2 focus-within:ring-emerald-500 focus-within:border-emerald-500"
                            }`}
                          >
                            <input
                              type="number"
                              inputMode="decimal"
                              step="any"
                              disabled={isLocked}
                              placeholder="ยังไม่กรอก"
                              value={draft[row.id]?.val2 ?? ""}
                              onChange={(e) =>
                                handleDraftChange(row.id, "val2", e.target.value)
                              }
                              className="min-w-0 flex-1 w-full bg-transparent px-3 py-1.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 tabular-nums text-right focus:outline-none disabled:text-slate-700"
                            />
                            <span className="shrink-0 px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-slate-50 border-l border-slate-200 select-none">
                              {row.unit2}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-300 px-2">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className="inline-flex items-center justify-center text-slate-500 bg-slate-100 p-1.5 rounded-full shrink-0"
                          title="แถวมาตรฐานไม่สามารถลบได้"
                          aria-label="แถวมาตรฐานไม่สามารถลบได้"
                        >
                          <Lock className="w-3.5 h-3.5" />
                        </span>
                      </td>
                    </tr>
                  ))}

                  {customRows.length > 0 && (
                    <tr className="bg-amber-100/70 border-y border-amber-200/80">
                      <td
                        colSpan={5}
                        className="py-1.5 px-3 text-xs font-semibold text-amber-900"
                      >
                        รายการสินค้าเพิ่มเติม (เพิ่ม/แก้ไข/ลบได้ · ใช้ร่วมกันทุกสาขา · หน่วย: ชุด / บาท)
                      </td>
                    </tr>
                  )}

                  {customRows.map((row, idx) => (
                    <tr
                      key={row.id}
                      className="bg-amber-50/80 hover:bg-amber-100/60 transition-colors"
                    >
                      <td className="py-2.5 px-3 text-amber-700/80 tabular-nums text-xs">
                        {fixedRows.length + idx + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">
                          {row.name}
                        </div>
                        <div className="text-[11px] text-amber-800/80">
                          {row.carry_over ? "เก็บไว้สำหรับวันถัดไป" : "เฉพาะวันนี้เท่านั้น"}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div
                          className={`flex items-center rounded-lg border overflow-hidden ${
                            isLocked
                              ? "border-slate-200 bg-slate-100"
                              : "border-amber-300/90 bg-white focus-within:ring-2 focus-within:ring-amber-400 focus-within:border-amber-400"
                          }`}
                        >
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            disabled={isLocked}
                            placeholder="ยังไม่กรอก"
                            value={draft[row.id]?.val1 ?? ""}
                            onChange={(e) =>
                              handleDraftChange(row.id, "val1", e.target.value)
                            }
                            className="min-w-0 flex-1 w-full bg-transparent px-3 py-1.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 tabular-nums text-right focus:outline-none disabled:text-slate-700"
                          />
                          <span className="shrink-0 px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-slate-50 border-l border-slate-200 select-none">
                            {row.unit1}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        {row.value_count === 2 ? (
                          <div
                            className={`flex items-center rounded-lg border overflow-hidden ${
                              isLocked
                                ? "border-slate-200 bg-slate-100"
                                : "border-amber-300/90 bg-white focus-within:ring-2 focus-within:ring-amber-400 focus-within:border-amber-400"
                            }`}
                          >
                            <input
                              type="number"
                              inputMode="decimal"
                              step="any"
                              disabled={isLocked}
                              placeholder="ยังไม่กรอก"
                              value={draft[row.id]?.val2 ?? ""}
                              onChange={(e) =>
                                handleDraftChange(row.id, "val2", e.target.value)
                              }
                              className="min-w-0 flex-1 w-full bg-transparent px-3 py-1.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 tabular-nums text-right focus:outline-none disabled:text-slate-700"
                            />
                            <span className="shrink-0 px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-slate-50 border-l border-slate-200 select-none">
                              {row.unit2}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-300 px-2">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="inline-flex items-center justify-center gap-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditRowModal(row)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:bg-amber-200/60 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                            title="แก้ไขรูปแบบแถวสินค้า"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            แก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(row)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:bg-rose-50 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                            title="ลบแถวนี้ออกจากวันนี้ (วันก่อนหน้าจะไม่หาย)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            ลบ
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {currentSubmission && (
              <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
                <span>
                  บันทึกโดย:{" "}
                  <strong className="text-slate-700">
                    {currentSubmission.submitted_by_name ?? "ผู้ใช้งาน"}
                  </strong>{" "}
                  เมื่อ{" "}
                  {new Date(currentSubmission.submitted_at).toLocaleString("th-TH")}
                </span>
                {currentSubmission.updated_by && (
                  <span>
                    แก้ไขล่าสุดโดย:{" "}
                    <strong className="text-slate-700">
                      {currentSubmission.updated_by_name ?? "ผู้ใช้งาน"}
                    </strong>{" "}
                    เมื่อ{" "}
                    {new Date(currentSubmission.updated_at).toLocaleString("th-TH")}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Dedicated bottom Save footer bar (separated from top Edit button) */}
        {!loading && (
          <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              {currentSubmission && !isEditing
                ? 'บันทึกผลัดนี้แล้ว หากต้องการแก้ไขให้กดปุ่ม "แก้ไขข้อมูล" ด้านบน'
                : currentSubmission && isEditing
                  ? 'กำลังอยู่ในโหมดแก้ไขข้อมูล กรุณากดปุ่ม "บันทึกการแก้ไข" ด้านขวาเพื่อยืนยัน'
                  : "ตรวจสอบตัวเลขให้ครบถ้วนแล้วกดปุ่มบันทึกด้านขวามือ"}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!currentSubmission && (
                <button
                  type="button"
                  disabled={saving || loading || !selectedBranch}
                  onClick={() => handleSaveShift(false)}
                  className="flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  บันทึกยอดขายผลัด{SHIFT_LABELS[selectedShift]}
                </button>
              )}
              {currentSubmission && isEditing && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSaveShift(true)}
                  className="flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  บันทึกการแก้ไข
                </button>
              )}
              {currentSubmission && !isEditing && (
                <button
                  type="button"
                  disabled
                  className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-200 text-slate-500 text-sm font-semibold cursor-not-allowed"
                >
                  <Lock className="w-4 h-4" />
                  บันทึกแล้ว (ไม่สามารถบันทึกซ้ำได้)
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Daily Summary Table (Memoized so typing doesn't re-render it) */}
      <DailySummaryTable
        date={date}
        userRole={user.role}
        data={data}
        selectedBranch={selectedBranch}
        tableViewMode={tableViewMode}
        setTableViewMode={setTableViewMode}
        tableShiftFilter={tableShiftFilter}
        setTableShiftFilter={setTableShiftFilter}
        submissionMap={submissionMap}
        submissionSet={submissionSet}
        entryMap={entryMap}
      />

      {/* Add / Edit Custom Row Modal */}
      {showRowModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingRow ? "แก้ไขรูปแบบแถวสินค้า" : "เพิ่มแถวสินค้าใหม่"}
              </h3>
              <button
                type="button"
                onClick={() => setShowRowModal(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCustomRow} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  ชื่อสินค้า <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={rowFormName}
                  onChange={(e) => setRowFormName(e.target.value)}
                  placeholder="เช่น ชุดเบเกอรี่ปีใหม่, โปรโมชั่นเครื่องดื่ม"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  รูปแบบหน่วยที่ต้องการกรอก <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label
                    className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      rowFormUseSet
                        ? "bg-amber-50 border-amber-400 text-amber-900"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={rowFormUseSet}
                      onChange={(e) => setRowFormUseSet(e.target.checked)}
                      className="w-4 h-4 accent-amber-600 rounded"
                    />
                    <span className="text-sm font-semibold">ชุด</span>
                  </label>
                  <label
                    className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                      rowFormUseBaht
                        ? "bg-amber-50 border-amber-400 text-amber-900"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={rowFormUseBaht}
                      onChange={(e) => setRowFormUseBaht(e.target.checked)}
                      className="w-4 h-4 accent-amber-600 rounded"
                    />
                    <span className="text-sm font-semibold">บาท</span>
                  </label>
                </div>
                {!rowFormUseSet && !rowFormUseBaht ? (
                  <p className="text-xs text-rose-600 mt-1.5">
                    กรุณาเลือกอย่างน้อย 1 หน่วย (ชุด หรือ บาท หรือเลือกทั้ง 2)
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 mt-1.5">
                    รูปแบบที่จะแสดง:{" "}
                    <strong className="text-slate-700">
                      {rowFormUseSet && rowFormUseBaht
                        ? "ชุด / บาท"
                        : rowFormUseSet
                          ? "ชุด"
                          : "บาท"}
                    </strong>
                  </p>
                )}
              </div>

              <label className="flex items-start gap-3 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rowFormCarryOver}
                  onChange={(e) => setRowFormCarryOver(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-emerald-600 rounded"
                />
                <div className="text-sm">
                  <div className="font-semibold text-emerald-900">
                    เก็บไว้สำหรับวันถัดไป
                  </div>
                  <div className="text-xs text-emerald-700 mt-0.5">
                    แถวนี้จะแสดงอัตโนมัติในวันถัดไปจนกว่าจะมีคนลบออก (การลบในวันปัจจุบันจะไม่กระทบวันก่อนหน้า)
                  </div>
                </div>
              </label>

              <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-600">
                แถวที่เพิ่มจะแสดงให้ผู้ใช้งานสาขาอื่นเห็นและกรอกข้อมูลได้ทันที โดยแยกยอดขายเป็นของแต่ละสาขา
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingRow || (!rowFormUseSet && !rowFormUseBaht)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {savingRow && <Loader2 className="w-4 h-4 animate-spin" />}
                  {editingRow ? "บันทึกการแก้ไข" : "เพิ่มแถวสินค้า"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
