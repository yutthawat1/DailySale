"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Ban,
  Building2,
  CheckCircle2,
  Edit3,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { ALL_POSITIONS, roleLabel } from "@/lib/constants";
import type { Branch, UserPosition, UserProfile } from "@/lib/types";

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
  const [tab, setTab] = useState<"users" | "branches">("users");
  const [users, setUsers] = useState<UserProfile[]>(initialUsers ?? []);
  const [branches, setBranches] = useState<Branch[]>(initialBranches ?? []);
  const [loading, setLoading] = useState(!initialUsers);
  const skipInitialFetch = useRef(Boolean(initialUsers));
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "admin" | "fc" | "user">("all");
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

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

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: json.error ?? "โหลดข้อมูลไม่สำเร็จ" });
        return;
      }
      setUsers(json.users ?? []);
      setBranches(json.branches ?? []);
    } catch {
      setBanner({ type: "error", text: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    loadData();
  }, [loadData]);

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
    setFormPosition("FC");
    setFormBranch(branches[0]?.branch_code ?? "5400");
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
      await loadData();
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
    await loadData();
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
    await loadData();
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
      await loadData();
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
    await loadData();
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-xs">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              จัดการผู้ใช้งานและสาขา (Admin)
            </h1>
            <p className="text-xs text-slate-500">
              เพิ่ม ลบ แบน แก้ไขข้อมูลผู้ใช้ทุกคน และสามารถเพิ่ม FC ได้มากกว่า 1 คน
            </p>
          </div>
        </div>

        <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab("users")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg cursor-pointer ${
              tab === "users" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            ผู้ใช้งาน ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("branches")}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg cursor-pointer ${
              tab === "branches" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            สาขา ({branches.length})
          </button>
        </div>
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

      {tab === "users" ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาชื่อ, Gmail, เลขสาขา..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) =>
                  setRoleFilter(e.target.value as "all" | "admin" | "fc" | "user")
                }
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium bg-white cursor-pointer"
              >
                <option value="all">ทุกสิทธิ์</option>
                <option value="admin">Admin</option>
                <option value="fc">FC</option>
                <option value="user">ผู้ใช้งานปกติ</option>
              </select>
            </div>

            <button
              type="button"
              onClick={openCreateModal}
              className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              เพิ่มผู้ใช้ / เพิ่ม FC
            </button>
          </div>

          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-slate-500 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
              กำลังโหลดรายชื่อผู้ใช้...
            </div>
          ) : (
            <div className="overflow-x-auto">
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
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              title="แก้ไขข้อมูล"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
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
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUser(u)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="ลบผู้ใช้"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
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
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs h-fit">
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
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
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              รายการสาขาทั้งหมด (เรียงจากน้อยไปมาก)
            </div>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {branches.map((b) => (
                  <tr key={b.branch_code} className="hover:bg-slate-50">
                    <td className="py-3 px-5 font-mono font-bold text-emerald-700 w-28">
                      {b.branch_code}
                    </td>
                    <td className="py-3 px-4 text-slate-800">{b.branch_name}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteBranch(b.branch_code)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="ลบสาขา"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit User Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingUser ? "แก้ไขข้อมูลผู้ใช้งาน" : "เพิ่มผู้ใช้งานใหม่"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ชื่อ - นามสกุลจริง <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ตำแหน่ง <span className="text-rose-500">*</span>
                </label>
                <select
                  value={formPosition}
                  onChange={(e) => setFormPosition(e.target.value as UserPosition)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {ALL_POSITIONS.map((pos) => (
                    <option key={pos} value={pos}>
                      {pos}
                    </option>
                  ))}
                </select>
                {formPosition === "FC" && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Admin สามารถเพิ่มบัญชีระดับ FC ได้มากกว่า 1 คน
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  เลขสาขา (เว้นว่างได้สำหรับ Admin / FC)
                </label>
                <input
                  type="text"
                  value={formBranch}
                  onChange={(e) => setFormBranch(e.target.value)}
                  placeholder="เช่น 5400"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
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
