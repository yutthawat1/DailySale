"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Ban,
  Building2,
  CheckCircle2,
  Database,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  ALL_POSITIONS,
  DEFAULT_RETENTION_DAYS,
  MG_ASSIGNABLE_POSITIONS,
  roleLabel,
} from "@/lib/constants";
import { AdminTableSkeleton } from "@/components/Skeletons";
import {
  fetchJsonCached,
  invalidateClientCache,
} from "@/lib/client-cache";
import type {
  Branch,
  RetentionCleanupPreview,
  UserPosition,
  UserProfile,
} from "@/lib/types";

interface AdminWorkspaceProps {
  currentAdmin: UserProfile;
  initialUsers?: UserProfile[];
  initialBranches?: Branch[];
}

export function AdminWorkspace({
  currentAdmin,
  initialUsers,
  initialBranches,
}: AdminWorkspaceProps) {
  const isAdmin = currentAdmin.role === "admin";
  const isFc = currentAdmin.role === "fc";
  const isMg = currentAdmin.role === "mg";
  const [tab, setTab] = useState<"users" | "branches" | "retention">("users");
  const [users, setUsers] = useState<UserProfile[]>(initialUsers ?? []);
  const [branches, setBranches] = useState<Branch[]>(initialBranches ?? []);
  const [loading, setLoading] = useState(!initialUsers);
  const skipInitialFetch = useRef(Boolean(initialUsers));
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "admin" | "fc" | "mg" | "user">("all");
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Retention cleanup state (Admin only)
  const [retentionDays, setRetentionDays] = useState<365 | 730>(
    DEFAULT_RETENTION_DAYS
  );
  const [retentionPreview, setRetentionPreview] =
    useState<RetentionCleanupPreview | null>(null);
  const [retentionLoading, setRetentionLoading] = useState(false);
  const [retentionRunning, setRetentionRunning] = useState(false);

  // User modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formPosition, setFormPosition] = useState<UserPosition>("FC");
  const [formBranch, setFormBranch] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Branch form
  const [newBranchCode, setNewBranchCode] = useState("");
  const [newBranchName, setNewBranchName] = useState("");
  const [addingBranch, setAddingBranch] = useState(false);

  const loadData = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    try {
      const json = await fetchJsonCached<{
        users?: UserProfile[];
        branches?: Branch[];
      }>(`admin:users:${currentAdmin.role}:${currentAdmin.branch_code ?? "all"}`, "/api/admin/users", {
        ttlMs: 30_000,
        forceRefresh,
      });
      setUsers(json.users ?? []);
      setBranches(json.branches ?? []);
    } catch (err) {
      setBanner({
        type: "error",
        text:
          err instanceof Error ? err.message : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้",
      });
    } finally {
      setLoading(false);
    }
  }, [currentAdmin.branch_code, currentAdmin.role]);

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    loadData();
  }, [loadData]);

  const loadRetentionPreview = useCallback(
    async (days: 365 | 730, forceRefresh = false) => {
      setRetentionLoading(true);
      try {
        const json = await fetchJsonCached<{ preview?: RetentionCleanupPreview }>(
          `admin:retention:${days}`,
          `/api/admin/retention?days=${days}`,
          { ttlMs: 30_000, forceRefresh }
        );
        setRetentionPreview(json.preview ?? null);
      } catch (err) {
        setBanner({
          type: "error",
          text:
            err instanceof Error ? err.message : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้",
        });
      } finally {
        setRetentionLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (isAdmin && tab === "retention") {
      loadRetentionPreview(retentionDays);
    }
  }, [isAdmin, tab, retentionDays, loadRetentionPreview]);

  async function handleRunRetentionCleanup() {
    if (!retentionPreview || retentionPreview.countsToDelete.total === 0) {
      return;
    }
    const yearsLabel = retentionDays === 365 ? "1 ปี" : "2 ปี";
    const confirmed = window.confirm(
      `ยืนยันลบข้อมูลรายวันที่เก่ากว่า ${yearsLabel} (ก่อนวันที่ ${retentionPreview.cutoffDate}) จำนวน ${retentionPreview.countsToDelete.total.toLocaleString("th-TH")} รายการแบบถาวร?\n\nระบบจะไม่ลบสาขา บัญชีผู้ใช้ และแถวสินค้ามาตรฐาน 11 รายการ`
    );
    if (!confirmed) return;

    setRetentionRunning(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/retention", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retentionDays }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: json.error ?? "ลบข้อมูลเก่าไม่สำเร็จ",
        });
        return;
      }
      setRetentionPreview(json.preview ?? null);
      invalidateClientCache("admin:");
      invalidateClientCache("daily:");
      invalidateClientCache("charts:");
      invalidateClientCache("sheet:");
      setBanner({
        type: "success",
        text: `ลบข้อมูลเก่ากว่า ${yearsLabel} เรียบร้อยแล้ว (${(
          json.result?.deleted?.total ?? 0
        ).toLocaleString("th-TH")} รายการ)`,
      });
    } catch {
      setBanner({ type: "error", text: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้" });
    } finally {
      setRetentionRunning(false);
    }
  }

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.branch_code ?? "").toLowerCase().includes(q) ||
        u.position.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  function openCreateModal() {
    setEditingUser(null);
    setFormName("");
    setFormEmail("");
    setFormPassword("");
    setFormPosition(isAdmin ? "FC" : "พนักงานธรรมดา");
    setFormBranch(
      isAdmin
        ? branches[0]?.branch_code ?? "5400"
        : currentAdmin.branch_code ?? ""
    );
    setModalOpen(true);
  }

  function openEditModal(user: UserProfile) {
    setEditingUser(user);
    setFormName(user.full_name);
    setFormEmail(user.email);
    setFormPassword("");
    setFormPosition(user.position);
    setFormBranch(user.branch_code ?? "");
    setModalOpen(true);
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setBanner(null);

    try {
      const url = editingUser
        ? `/api/admin/users/${encodeURIComponent(editingUser.id)}`
        : "/api/admin/users";
      const method = editingUser ? "PATCH" : "POST";
      const payload: Record<string, unknown> = {
        full_name: formName.trim(),
        email: formEmail.trim().toLowerCase(),
        position: formPosition,
        branch_code: formBranch.trim() || null,
      };
      if (formPassword.trim()) {
        payload.password = formPassword;
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: json.error ?? "บันทึกข้อมูลไม่สำเร็จ" });
        return;
      }

      setModalOpen(false);
      setBanner({
        type: "success",
        text: editingUser
          ? `แก้ไขข้อมูล "${json.user.full_name}" เรียบร้อยแล้ว`
          : `เพิ่มผู้ใช้งาน "${json.user.full_name}" (${json.user.position}) เรียบร้อยแล้ว`,
      });
      invalidateClientCache("admin:");
      await loadData(true);
    } catch {
      setBanner({ type: "error", text: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleBan(user: UserProfile) {
    const action = user.is_banned ? "ปลดแบน" : "ระงับการใช้งาน (แบน)";
    if (!window.confirm(`ต้องการ${action}บัญชี "${user.full_name}" ใช่หรือไม่?`)) {
      return;
    }
    setBanner(null);
    const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_banned: !user.is_banned }),
    });
    const json = await res.json();
    if (!res.ok) {
      setBanner({ type: "error", text: json.error ?? "ดำเนินการไม่สำเร็จ" });
      return;
    }
    setBanner({
      type: "success",
      text: `${action}บัญชี "${user.full_name}" เรียบร้อยแล้ว`,
    });
    invalidateClientCache("admin:");
    await loadData(true);
  }

  async function handleDeleteUser(user: UserProfile) {
    if (
      !window.confirm(
        `ต้องการลบบัญชี "${user.full_name}" (${user.email}) ถาวรใช่หรือไม่?`
      )
    ) {
      return;
    }
    setBanner(null);
    const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      setBanner({ type: "error", text: json.error ?? "ลบบัญชีไม่สำเร็จ" });
      return;
    }
    setBanner({ type: "success", text: `ลบบัญชี "${user.full_name}" แล้ว` });
    invalidateClientCache("admin:");
    await loadData(true);
  }

  async function handleAddBranch(e: React.FormEvent) {
    e.preventDefault();
    if (!newBranchCode.trim()) return;
    setAddingBranch(true);
    setBanner(null);
    try {
      const res = await fetch("/api/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branch_code: newBranchCode.trim(),
          branch_name: newBranchName.trim() || `สาขา ${newBranchCode.trim()}`,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: json.error ?? "เพิ่มสาขาไม่สำเร็จ" });
        return;
      }
      setNewBranchCode("");
      setNewBranchName("");
      setBanner({
        type: "success",
        text: `บันทึกสาขา ${json.branch.branch_code} เรียบร้อยแล้ว`,
      });
      invalidateClientCache("admin:");
      await loadData(true);
    } finally {
      setAddingBranch(false);
    }
  }

  async function handleDeleteBranch(code: string) {
    if (!window.confirm(`ต้องการลบสาขา ${code} ใช่หรือไม่?`)) return;
    setBanner(null);
    const res = await fetch(`/api/branches/${encodeURIComponent(code)}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      setBanner({ type: "error", text: json.error ?? "ลบสาขาไม่สำเร็จ" });
      return;
    }
    setBanner({ type: "success", text: `ลบสาขา ${code} แล้ว` });
    invalidateClientCache("admin:");
    await loadData(true);
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0 ${
              isAdmin ? "bg-rose-600" : isFc ? "bg-amber-600" : "bg-indigo-600"
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              {isAdmin
                ? "จัดการผู้ใช้งานและสาขา (Admin)"
                : isFc
                  ? "จัดการผู้ใช้งานระดับ MG (FC)"
                  : `จัดการผู้ใช้งานสาขา ${currentAdmin.branch_code ?? "—"} (MG)`}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAdmin
                ? "เพิ่ม ลบ แบน แก้ไขข้อมูลผู้ใช้ทุกคน และสามารถเพิ่ม FC ได้มากกว่า 1 คน"
                : isFc
                  ? "ดูรายชื่อผู้จัดการร้าน (MG) ทุกสาขา และแบน/ปลดแบนบัญชีได้เท่านั้น"
                  : "เพิ่ม แก้ไข และแบนผู้ใช้งานในสาขาของตนเองได้ (ไม่สามารถลบบัญชีผู้ใช้ได้)"}
            </p>
          </div>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap w-full sm:w-auto bg-slate-100 p-1 rounded-xl text-xs font-semibold shrink-0 gap-1 sm:gap-0">
            <button
              type="button"
              onClick={() => setTab("users")}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap ${
                tab === "users" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              ผู้ใช้งาน ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("branches")}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap ${
                tab === "branches" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              สาขา ({branches.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("retention")}
              className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg cursor-pointer whitespace-nowrap ${
                tab === "retention" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              จัดการข้อมูล
            </button>
          </div>
        )}
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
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

      {!isAdmin || tab === "users" ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0 sm:max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาชื่อ, Gmail, เลขสาขา..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              {!isFc && (
                <select
                  value={roleFilter}
                  onChange={(e) =>
                    setRoleFilter(
                      e.target.value as "all" | "admin" | "fc" | "mg" | "user"
                    )
                  }
                  className="w-full sm:w-auto px-3 py-2 rounded-xl border border-slate-300 text-base sm:text-sm font-medium text-slate-900 bg-white cursor-pointer"
                >
                  <option value="all">ทุกสิทธิ์</option>
                  {isAdmin && <option value="admin">Admin</option>}
                  {isAdmin && <option value="fc">FC</option>}
                  <option value="mg">MG</option>
                  <option value="user">ผู้ใช้งานปกติ</option>
                </select>
              )}
            </div>

            {!isFc && (
              <button
                type="button"
                onClick={openCreateModal}
                className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                {isAdmin ? "เพิ่มผู้ใช้ / เพิ่ม FC" : "เพิ่มผู้ใช้ในสาขา"}
              </button>
            )}
          </div>

          {loading ? (
            <AdminTableSkeleton />
          ) : (
            <>
              {filteredUsers.length === 0 && (
                <div className="py-12 px-4 text-center text-sm text-slate-500">
                  ไม่พบผู้ใช้งานที่ตรงกับเงื่อนไขการค้นหา
                </div>
              )}

              {/* Mobile User Cards (fits screen with zero horizontal scroll) */}
              {filteredUsers.length > 0 && (
                <div className="md:hidden divide-y divide-slate-100">
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === currentAdmin.id;
                    return (
                      <div key={u.id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-900 break-words">
                              {u.full_name}
                              {isSelf && (
                                <span className="ml-1.5 text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded-full align-middle">
                                  คุณ
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-mono text-slate-600 break-all mt-0.5">
                              {u.email}
                            </div>
                          </div>
                          {u.is_banned ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full shrink-0">
                              <Ban className="w-3 h-3" />
                              ถูกแบน
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full shrink-0">
                              <UserCheck className="w-3 h-3" />
                              ปกติ
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                              u.role === "admin"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : u.role === "fc"
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : u.role === "mg"
                                    ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {roleLabel(u.role)}
                          </span>
                          <span className="text-[11px] font-medium bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                            {u.position}
                          </span>
                          <span className="text-[11px] font-mono font-medium bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full">
                            {u.branch_code ? `สาขา ${u.branch_code}` : "ทุกสาขา"}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          {!isFc && (
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              แก้ไข
                            </button>
                          )}
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleBan(u)}
                                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                                  u.is_banned
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                    : "border-amber-200 bg-amber-50 text-amber-800"
                                }`}
                              >
                                {u.is_banned ? (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5" />
                                    ปลดแบน
                                  </>
                                ) : (
                                  <>
                                    <Ban className="w-3.5 h-3.5" />
                                    แบน
                                  </>
                                )}
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUser(u)}
                                  className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-semibold cursor-pointer shrink-0"
                                  title="ลบผู้ใช้"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  ลบ
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Desktop Table */}
              {filteredUsers.length > 0 && (
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                        <th className="py-3 px-4 text-left font-semibold">ชื่อ - นามสกุล</th>
                        <th className="py-3 px-4 text-left font-semibold">Gmail</th>
                        <th className="py-3 px-4 text-left font-semibold">ตำแหน่ง</th>
                        <th className="py-3 px-4 text-left font-semibold">ระดับสิทธิ์</th>
                        <th className="py-3 px-4 text-center font-semibold">เลขสาขา</th>
                        <th className="py-3 px-4 text-center font-semibold">สถานะ</th>
                        <th className="py-3 px-4 text-right font-semibold">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredUsers.map((u) => {
                        const isSelf = u.id === currentAdmin.id;
                        return (
                          <tr key={u.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4 font-semibold text-slate-900">
                              {u.full_name}
                              {isSelf && (
                                <span className="ml-1.5 text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded-full">
                                  คุณ
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-600 font-mono text-xs">
                              {u.email}
                            </td>
                            <td className="py-3 px-4 text-slate-700">{u.position}</td>
                            <td className="py-3 px-4">
                              <span
                                className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                                  u.role === "admin"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : u.role === "fc"
                                      ? "bg-amber-50 text-amber-800 border-amber-200"
                                      : u.role === "mg"
                                        ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                              >
                                {roleLabel(u.role)}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center font-mono text-slate-700">
                              {u.branch_code ?? "—"}
                            </td>
                            <td className="py-3 px-4 text-center">
                              {u.is_banned ? (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full">
                                  <Ban className="w-3 h-3" />
                                  ถูกแบน
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">
                                  <UserCheck className="w-3 h-3" />
                                  ปกติ
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-1.5">
                                {!isFc && (
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(u)}
                                    className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                    title="แก้ไขข้อมูล"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                )}
                                {!isSelf && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleBan(u)}
                                      className={`p-1.5 rounded-lg cursor-pointer ${
                                        u.is_banned
                                          ? "text-emerald-600 hover:bg-emerald-50"
                                          : "text-amber-600 hover:bg-amber-50"
                                      }`}
                                      title={u.is_banned ? "ปลดแบน" : "แบนผู้ใช้"}
                                    >
                                      {u.is_banned ? (
                                        <UserCheck className="w-4 h-4" />
                                      ) : (
                                        <Ban className="w-4 h-4" />
                                      )}
                                    </button>
                                    {isAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteUser(u)}
                                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                        title="ลบผู้ใช้"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      ) : tab === "branches" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs h-fit">
            <h2 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-600" />
              เพิ่ม / แก้ไขชื่อสาขา
            </h2>
            <form onSubmit={handleAddBranch} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  เลขสาขา <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newBranchCode}
                  onChange={(e) => setNewBranchCode(e.target.value)}
                  placeholder="เช่น 24209"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ชื่อสาขา
                </label>
                <input
                  type="text"
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  placeholder="เช่น สาขา 24209"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={addingBranch}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                บันทึกสาขา
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              รายการสาขาทั้งหมด (เรียงจากน้อยไปมาก)
            </div>
            <div className="divide-y divide-slate-100">
              {branches.map((b) => (
                <div
                  key={b.branch_code}
                  className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono font-bold text-emerald-700 text-sm w-16 sm:w-20 shrink-0">
                      {b.branch_code}
                    </span>
                    <span className="text-sm text-slate-800 break-words min-w-0">
                      {b.branch_name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteBranch(b.branch_code)}
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                    title="ลบสาขา"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-5">
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-emerald-950">
                  ระบบล้างข้อมูลรายวันอัตโนมัติ (Retention Policy)
                </h2>
                <p className="text-xs sm:text-sm text-emerald-800 mt-0.5">
                  {retentionPreview?.autoCleanupSchedule ??
                    "อัตโนมัติวันที่ 1 ของทุกเดือน เวลา 03:00 น. (เก็บข้อมูลย้อนหลัง 2 ปี)"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => loadRetentionPreview(retentionDays, true)}
              disabled={retentionLoading || retentionRunning}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 cursor-pointer disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${retentionLoading ? "animate-spin" : ""}`}
              />
              รีเฟรชข้อมูล
            </button>
          </div>

          {retentionLoading && !retentionPreview ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-emerald-600" />
              กำลังคำนวณปริมาณข้อมูลในฐานข้อมูล...
            </div>
          ) : retentionPreview ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                  <div className="text-xs font-medium text-slate-500">
                    แถวยอดขายทั้งหมด (sales_entries)
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {retentionPreview.currentTotals.salesEntries.toLocaleString("th-TH")}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    บันทึกผลัด {retentionPreview.currentTotals.shiftSubmissions.toLocaleString("th-TH")} แถว
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                  <div className="text-xs font-medium text-slate-500">
                    วันที่ข้อมูลเก่าสุดในระบบ
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1 font-mono">
                    {retentionPreview.oldestSaleDate ?? "—"}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    แถวสินค้าทั้งหมด {retentionPreview.currentTotals.productRows.toLocaleString("th-TH")} รายการ
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
                  <div className="text-xs font-medium text-slate-500">
                    ประมาณการพื้นที่ตารางยอดขาย
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {retentionPreview.currentTotals.estimatedStorageKb >= 1024
                      ? `${(retentionPreview.currentTotals.estimatedStorageKb / 1024).toFixed(2)} MB`
                      : `${retentionPreview.currentTotals.estimatedStorageKb.toLocaleString("th-TH")} KB`}
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            1,
                            ((retentionPreview.currentTotals.estimatedStorageKb /
                              1024) /
                              440) *
                              100
                          )
                        ).toFixed(1)}%`,
                      }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    เทียบโควตาข้อมูลจริง Free Plan (~440 MB จาก 500 MB)
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      ล้างข้อมูลเก่าด้วยตนเอง (Manual Cleanup)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      เลือกระยะเวลาที่ต้องการเก็บไว้ แล้วตรวจสอบจำนวนแถวก่อนกดลบ
                    </p>
                  </div>
                  <div className="flex w-full sm:w-auto bg-slate-100 p-1 rounded-xl text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setRetentionDays(365)}
                      disabled={retentionRunning}
                      className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-lg cursor-pointer whitespace-nowrap ${
                        retentionDays === 365
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      เก่ากว่า 1 ปี (365 วัน)
                    </button>
                    <button
                      type="button"
                      onClick={() => setRetentionDays(730)}
                      disabled={retentionRunning}
                      className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-lg cursor-pointer whitespace-nowrap ${
                        retentionDays === 730
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      เก่ากว่า 2 ปี (730 วัน)
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-xs font-semibold text-slate-700 mb-3">
                    รายการที่จะถูกลบ (ก่อนวันที่{" "}
                    <span className="font-mono text-slate-900">
                      {retentionPreview.cutoffDate}
                    </span>
                    )
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div className="bg-white rounded-lg border border-slate-200 p-3">
                      <div className="text-lg font-bold text-slate-900 tabular-nums">
                        {retentionPreview.countsToDelete.salesEntries.toLocaleString("th-TH")}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        sales_entries
                      </div>
                    </div>
                    <div className="bg-white rounded-lg border border-slate-200 p-3">
                      <div className="text-lg font-bold text-slate-900 tabular-nums">
                        {retentionPreview.countsToDelete.shiftSubmissions.toLocaleString("th-TH")}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        shift_submissions
                      </div>
                    </div>
                    <div className="bg-white rounded-lg border border-slate-200 p-3">
                      <div className="text-lg font-bold text-slate-900 tabular-nums">
                        {retentionPreview.countsToDelete.dailySheetRows.toLocaleString("th-TH")}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        daily_sheet_rows
                      </div>
                    </div>
                    <div className="bg-white rounded-lg border border-slate-200 p-3">
                      <div className="text-lg font-bold text-slate-900 tabular-nums">
                        {retentionPreview.countsToDelete.stoppedProductRows.toLocaleString("th-TH")}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        สินค้าที่หยุดใช้แล้ว
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-slate-600">
                    ปลอดภัย: ระบบจะ<strong>ไม่ลบ</strong>สาขา, บัญชีผู้ใช้, และแถวสินค้ามาตรฐาน 11 รายการ
                  </p>
                  <button
                    type="button"
                    onClick={handleRunRetentionCleanup}
                    disabled={
                      retentionRunning ||
                      retentionLoading ||
                      retentionPreview.countsToDelete.total === 0
                    }
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                  >
                    {retentionRunning ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                    {retentionPreview.countsToDelete.total === 0
                      ? "ไม่มีข้อมูลที่เกินกำหนด"
                      : `ลบข้อมูลเก่ากว่า ${retentionDays === 365 ? "1" : "2"} ปี (${retentionPreview.countsToDelete.total.toLocaleString("th-TH")})`}
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      )}

      {/* Create / Edit User Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold text-slate-900">
                {editingUser ? "แก้ไขข้อมูลผู้ใช้งาน" : "เพิ่มผู้ใช้งานใหม่"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={handleSaveUser}
              className="p-5 space-y-3.5 overflow-y-auto flex-1"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ชื่อ - นามสกุลจริง <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2.5 sm:py-2 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Gmail <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="user@gmail.com"
                  className="w-full px-3 py-2.5 sm:py-2 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ตำแหน่ง <span className="text-rose-500">*</span>
                </label>
                <select
                  value={formPosition}
                  disabled={isMg && editingUser?.id === currentAdmin.id}
                  onChange={(e) => setFormPosition(e.target.value as UserPosition)}
                  className="w-full px-3 py-2.5 sm:py-2 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white disabled:bg-slate-100 disabled:text-slate-600"
                >
                  {(isAdmin ? ALL_POSITIONS : MG_ASSIGNABLE_POSITIONS).map((pos) => (
                    <option key={pos} value={pos}>
                      {pos}
                    </option>
                  ))}
                </select>
                {isAdmin && formPosition === "FC" && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Admin สามารถเพิ่มบัญชีระดับ FC ได้มากกว่า 1 คน
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {isAdmin
                    ? "เลขสาขา (เว้นว่างได้สำหรับ Admin / FC)"
                    : "เลขสาขา (ล็อกตามสาขาของคุณ)"}
                </label>
                {isMg ? (
                  <input
                    type="text"
                    readOnly
                    value={currentAdmin.branch_code ?? ""}
                    className="w-full px-3 py-2.5 sm:py-2 rounded-xl border border-slate-200 text-base sm:text-sm text-slate-600 bg-slate-100"
                  />
                ) : (
                  <>
                    <input
                      type="text"
                      list="admin-branch-options"
                      value={formBranch}
                      onChange={(e) => setFormBranch(e.target.value)}
                      placeholder="เช่น 5400"
                      className="w-full px-3 py-2.5 sm:py-2 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white"
                    />
                    <datalist id="admin-branch-options">
                      {branches.map((b) => (
                        <option key={b.branch_code} value={b.branch_code}>
                          {b.branch_name}
                        </option>
                      ))}
                    </datalist>
                  </>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  รหัสผ่าน{" "}
                  {editingUser ? (
                    <span className="text-slate-400 font-normal">
                      (เว้นว่างหากไม่ต้องการเปลี่ยน)
                    </span>
                  ) : (
                    <span className="text-rose-500">*</span>
                  )}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  minLength={editingUser ? 0 : 6}
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  className="w-full px-3 py-2.5 sm:py-2 rounded-xl border border-slate-300 text-base sm:text-sm text-slate-900 bg-white"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 sm:flex-initial px-4 py-2.5 sm:py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 sm:flex-initial px-4 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  บันทึกข้อมูล
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
