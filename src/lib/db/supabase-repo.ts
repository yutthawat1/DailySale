import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  FIXED_ROW_IDS,
  addDays,
  compareBranchCodes,
  daysBetween,
  formatThaiDateShort,
  getBangkokToday,
  maxHistoryDaysForRole,
  parseNullableNumber,
  sumNullable,
} from "../constants";
import type {
  Branch,
  ChartsPayload,
  DailySalesPayload,
  DailySheetRow,
  DailyTrendPoint,
  EditableShiftType,
  EntryInput,
  ProductComparisonPoint,
  ProductRow,
  SalesEntry,
  SheetPayload,
  ShiftComparisonPoint,
  ShiftSubmission,
  ShiftType,
  UserProfile,
} from "../types";
import {
  AppError,
  type ChartsQuery,
  type CreateUserInput,
  type DataRepository,
  type UpdateUserInput,
} from "./interface";

let cachedAdminClient: SupabaseClient | null = null;

function getAdminClient(): SupabaseClient {
  if (cachedAdminClient) return cachedAdminClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new AppError("Supabase environment variables are not configured", 500);
  }
  cachedAdminClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cachedAdminClient;
}

function getAnonClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new AppError("Supabase environment variables are not configured", 500);
  }
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

async function fetchActiveRows(
  supabase: SupabaseClient,
  date: string
): Promise<ProductRow[]> {
  const [{ data: allRows, error: rowErr }, { data: overrides, error: ovErr }] =
    await Promise.all([
      supabase.from("product_rows").select("*"),
      supabase.from("daily_sheet_rows").select("*").eq("sale_date", date),
    ]);
  if (rowErr) throw new AppError(rowErr.message, 500);
  if (ovErr) throw new AppError(ovErr.message, 500);

  const ovMap = new Map<string, DailySheetRow>();
  for (const ov of (overrides ?? []) as DailySheetRow[]) {
    ovMap.set(ov.row_id, ov);
  }

  const active = ((allRows ?? []) as ProductRow[]).filter((row) => {
    if (row.is_fixed) return true;
    const ov = ovMap.get(row.id);
    if (ov) return !ov.is_deleted;
    if (row.created_for_date === date) return true;
    if (
      row.carry_over &&
      row.created_for_date !== null &&
      row.created_for_date <= date &&
      (row.stopped_after_date === null || date < row.stopped_after_date)
    ) {
      return true;
    }
    return false;
  });

  return active.sort((a, b) => {
    const orderA = ovMap.get(a.id)?.sort_order ?? a.sort_order;
    const orderB = ovMap.get(b.id)?.sort_order ?? b.sort_order;
    if (orderA !== orderB) return orderA - orderB;
    return a.created_at.localeCompare(b.created_at);
  });
}

async function recalculateTotalSupabase(
  supabase: SupabaseClient,
  saleDate: string,
  branchCode: string,
  userId: string
): Promise<ShiftSubmission | null> {
  const { data: nightSub } = await supabase
    .from("shift_submissions")
    .select("id")
    .eq("sale_date", saleDate)
    .eq("branch_code", branchCode)
    .eq("shift", "night")
    .maybeSingle();

  if (!nightSub) return null;

  const [activeRows, { data: shiftEntries }, { data: allRows }] =
    await Promise.all([
      fetchActiveRows(supabase, saleDate),
      supabase
        .from("sales_entries")
        .select("*")
        .eq("sale_date", saleDate)
        .eq("branch_code", branchCode)
        .in("shift", ["morning", "afternoon", "night"]),
      supabase.from("product_rows").select("id, value_count"),
    ]);

  const rowMeta = new Map<string, number>();
  for (const r of (allRows ?? []) as { id: string; value_count: number }[]) {
    rowMeta.set(r.id, r.value_count);
  }

  const lookup = new Map<string, SalesEntry>();
  const rowIds = new Set<string>(activeRows.map((r) => r.id));
  for (const e of (shiftEntries ?? []) as SalesEntry[]) {
    lookup.set(`${e.shift}:${e.row_id}`, e);
    rowIds.add(e.row_id);
  }

  const now = new Date().toISOString();
  const totalPayloads = Array.from(rowIds).map((rowId) => {
    const m = lookup.get(`morning:${rowId}`);
    const a = lookup.get(`afternoon:${rowId}`);
    const n = lookup.get(`night:${rowId}`);
    const valueCount = rowMeta.get(rowId) ?? 1;
    return {
      sale_date: saleDate,
      branch_code: branchCode,
      shift: "total" as ShiftType,
      row_id: rowId,
      val1: sumNullable([m?.val1, a?.val1, n?.val1]),
      val2: valueCount === 2 ? sumNullable([m?.val2, a?.val2, n?.val2]) : null,
      updated_at: now,
    };
  });

  if (totalPayloads.length > 0) {
    const { error: upsertErr } = await supabase
      .from("sales_entries")
      .upsert(totalPayloads, {
        onConflict: "sale_date,branch_code,shift,row_id",
      });
    if (upsertErr) throw new AppError(upsertErr.message, 500);
  }

  const { data: existingTotal } = await supabase
    .from("shift_submissions")
    .select("*")
    .eq("sale_date", saleDate)
    .eq("branch_code", branchCode)
    .eq("shift", "total")
    .maybeSingle();

  if (existingTotal) {
    const { data: updated, error } = await supabase
      .from("shift_submissions")
      .update({ updated_by: userId, updated_at: now })
      .eq("id", existingTotal.id)
      .select("*")
      .single();
    if (error) throw new AppError(error.message, 500);
    return updated as ShiftSubmission;
  }

  const { data: inserted, error } = await supabase
    .from("shift_submissions")
    .insert({
      sale_date: saleDate,
      branch_code: branchCode,
      shift: "total",
      submitted_by: userId,
      submitted_at: now,
      updated_by: userId,
      updated_at: now,
    })
    .select("*")
    .single();
  if (error) throw new AppError(error.message, 500);
  return inserted as ShiftSubmission;
}

async function attachNamesSupabase(
  supabase: SupabaseClient,
  submissions: ShiftSubmission[]
): Promise<ShiftSubmission[]> {
  if (submissions.length === 0) return [];
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name");
  const nameMap = new Map<string, string>();
  for (const p of (profiles ?? []) as { id: string; full_name: string }[]) {
    nameMap.set(p.id, p.full_name);
  }
  return submissions.map((s) => ({
    ...s,
    submitted_by_name: s.submitted_by ? nameMap.get(s.submitted_by) ?? null : null,
    updated_by_name: s.updated_by ? nameMap.get(s.updated_by) ?? null : null,
  }));
}

function normalizeBranchRow(row: {
  branch_code: string;
  branch_name?: string | null;
  name?: string | null;
  is_active?: boolean | null;
  created_at?: string | null;
}): Branch {
  return {
    branch_code: row.branch_code,
    branch_name: row.branch_name ?? row.name ?? `สาขา ${row.branch_code}`,
    is_active: row.is_active ?? true,
    created_at: row.created_at ?? new Date().toISOString(),
  };
}

export const supabaseRepo: DataRepository = {
  async findUserByEmail(email: string): Promise<UserProfile | null> {
    const supabase = getAdminClient();
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("email", email.trim().toLowerCase())
      .maybeSingle();
    return (data as UserProfile) ?? null;
  },

  async findUserById(id: string): Promise<UserProfile | null> {
    const supabase = getAdminClient();
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    return (data as UserProfile) ?? null;
  },

  async verifyPassword(email: string, password: string): Promise<UserProfile | null> {
    const anon = getAnonClient();
    const { data, error } = await anon.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error || !data.user) return null;
    const supabase = getAdminClient();
    const { data: profile } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", data.user.id)
      .maybeSingle();
    return (profile as UserProfile) ?? null;
  },

  async hasAnyFC(): Promise<boolean> {
    const supabase = getAdminClient();
    const { count } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "fc")
      .eq("is_banned", false);
    return (count ?? 0) > 0;
  },

  async listUsers(): Promise<UserProfile[]> {
    const supabase = getAdminClient();
    const { data, error } = await supabase.from("profiles").select("*");
    if (error) throw new AppError(error.message, 500);
    const rank = { admin: 0, fc: 1, user: 2 };
    return ((data ?? []) as UserProfile[]).sort((a, b) => {
      if (rank[a.role] !== rank[b.role]) return rank[a.role] - rank[b.role];
      return a.full_name.localeCompare(b.full_name, "th");
    });
  },

  async createUser(input: CreateUserInput): Promise<UserProfile> {
    const supabase = getAdminClient();
    const email = input.email.trim().toLowerCase();

    if (input.branch_code) {
      await this.ensureBranch(input.branch_code);
    }

    const { data: authData, error: authErr } =
      await supabase.auth.admin.createUser({
        email,
        password: input.password,
        email_confirm: true,
        user_metadata: {
          full_name: input.full_name.trim(),
          position: input.position,
        },
      });
    if (authErr || !authData.user) {
      const status = authErr?.message?.toLowerCase().includes("already") ? 409 : 400;
      throw new AppError(authErr?.message ?? "ไม่สามารถสร้างผู้ใช้ได้", status);
    }

    const { data: profile, error: profErr } = await supabase
      .from("profiles")
      .upsert(
        {
          id: authData.user.id,
          full_name: input.full_name.trim(),
          email,
          position: input.position,
          role: input.role,
          branch_code: input.branch_code ? input.branch_code.trim() : null,
          is_banned: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();
    if (profErr) {
      await supabase.auth.admin.deleteUser(authData.user.id);
      throw new AppError(profErr.message, 500);
    }
    return profile as UserProfile;
  },

  async updateUser(id: string, input: UpdateUserInput): Promise<UserProfile> {
    const supabase = getAdminClient();
    if (input.branch_code) {
      await this.ensureBranch(input.branch_code);
    }

    const authUpdates: { email?: string; password?: string; ban_duration?: string } = {};
    if (input.email !== undefined) authUpdates.email = input.email.trim().toLowerCase();
    if (input.password && input.password.trim().length > 0) {
      authUpdates.password = input.password;
    }
    if (input.is_banned !== undefined) {
      authUpdates.ban_duration = input.is_banned ? "876000h" : "none";
    }
    if (Object.keys(authUpdates).length > 0) {
      const { error: authErr } = await supabase.auth.admin.updateUserById(id, authUpdates);
      if (authErr) throw new AppError(authErr.message, 400);
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (input.full_name !== undefined) updates.full_name = input.full_name.trim();
    if (input.email !== undefined) updates.email = input.email.trim().toLowerCase();
    if (input.position !== undefined) updates.position = input.position;
    if (input.role !== undefined) updates.role = input.role;
    if (input.branch_code !== undefined) {
      updates.branch_code = input.branch_code ? input.branch_code.trim() : null;
    }
    if (input.is_banned !== undefined) updates.is_banned = input.is_banned;

    const { data, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new AppError(error.message, 500);
    return data as UserProfile;
  },

  async deleteUser(id: string): Promise<void> {
    const supabase = getAdminClient();
    const { error } = await supabase.auth.admin.deleteUser(id);
    if (error) throw new AppError(error.message, 500);
  },

  async listBranches(): Promise<Branch[]> {
    const supabase = getAdminClient();
    const { data, error } = await supabase
      .from("branches")
      .select("*")
      .eq("is_active", true);
    if (error) throw new AppError(error.message, 500);
    return ((data ?? []) as Parameters<typeof normalizeBranchRow>[0][])
      .map(normalizeBranchRow)
      .sort((a, b) => compareBranchCodes(a.branch_code, b.branch_code));
  },

  async ensureBranch(branchCode: string, branchName?: string): Promise<Branch> {
    const supabase = getAdminClient();
    const code = branchCode.trim();
    const { data: existing } = await supabase
      .from("branches")
      .select("*")
      .eq("branch_code", code)
      .maybeSingle();
    if (existing) {
      const normalized = normalizeBranchRow(
        existing as Parameters<typeof normalizeBranchRow>[0]
      );
      if (
        (branchName && branchName.trim() !== "") ||
        existing.is_active === false
      ) {
        const { data: updated, error } = await supabase
          .from("branches")
          .update({
            branch_name: branchName?.trim() || normalized.branch_name,
            is_active: true,
          })
          .eq("branch_code", code)
          .select("*")
          .single();
        if (error) throw new AppError(error.message, 500);
        return normalizeBranchRow(
          updated as Parameters<typeof normalizeBranchRow>[0]
        );
      }
      return normalized;
    }
    const { data: inserted, error } = await supabase
      .from("branches")
      .insert({
        branch_code: code,
        branch_name: branchName?.trim() || `สาขา ${code}`,
        is_active: true,
      })
      .select("*")
      .single();
    if (error) throw new AppError(error.message, 500);
    return normalizeBranchRow(
      inserted as Parameters<typeof normalizeBranchRow>[0]
    );
  },

  async deleteBranch(branchCode: string): Promise<void> {
    const supabase = getAdminClient();
    const code = branchCode.trim();
    const [{ count: subCount }, { count: userCount }] = await Promise.all([
      supabase
        .from("shift_submissions")
        .select("id", { count: "exact", head: true })
        .eq("branch_code", code),
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("branch_code", code),
    ]);
    if ((subCount ?? 0) > 0) {
      throw new AppError("ไม่สามารถลบสาขาที่มีข้อมูลยอดขายบันทึกไว้แล้วได้", 409);
    }
    if ((userCount ?? 0) > 0) {
      throw new AppError("ไม่สามารถลบสาขาที่มีผู้ใช้งานผูกอยู่ได้", 409);
    }
    const { error } = await supabase.from("branches").delete().eq("branch_code", code);
    if (error) throw new AppError(error.message, 500);
  },

  async getActiveRowsForDate(date: string): Promise<ProductRow[]> {
    return fetchActiveRows(getAdminClient(), date);
  },

  async createCustomRow(input: {
    name: string;
    sale_date: string;
    carry_over: boolean;
    created_by: string;
  }): Promise<ProductRow> {
    const supabase = getAdminClient();
    const trimmedName = input.name.trim();
    if (!trimmedName) throw new AppError("กรุณากรอกชื่อสินค้า", 400);

    const { data: maxData } = await supabase
      .from("product_rows")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1);
    const maxOrder = maxData?.[0]?.sort_order ?? 100;
    const id = `custom_${crypto.randomUUID().slice(0, 8)}`;

    const { data: row, error } = await supabase
      .from("product_rows")
      .insert({
        id,
        name: trimmedName,
        is_fixed: false,
        value_count: 1,
        unit1: "ชุด",
        unit2: null,
        sort_order: maxOrder + 1,
        carry_over: input.carry_over,
        created_for_date: input.sale_date,
        stopped_after_date: null,
        created_by: input.created_by,
      })
      .select("*")
      .single();
    if (error) throw new AppError(error.message, 500);

    await supabase.from("daily_sheet_rows").upsert({
      sale_date: input.sale_date,
      row_id: id,
      is_deleted: false,
      sort_order: maxOrder + 1,
    });

    return row as ProductRow;
  },

  async deleteCustomRowForDate(rowId: string, saleDate: string): Promise<void> {
    if (FIXED_ROW_IDS.has(rowId)) {
      throw new AppError("ไม่สามารถลบแถวสินค้ามาตรฐานได้", 400);
    }
    const supabase = getAdminClient();
    const { data: row } = await supabase
      .from("product_rows")
      .select("*")
      .eq("id", rowId)
      .maybeSingle();
    if (!row) throw new AppError("ไม่พบแถวสินค้านี้", 404);
    if (row.is_fixed) throw new AppError("ไม่สามารถลบแถวสินค้ามาตรฐานได้", 400);

    await supabase.from("daily_sheet_rows").upsert({
      sale_date: saleDate,
      row_id: rowId,
      is_deleted: true,
      sort_order: row.sort_order,
    });

    if (
      row.carry_over &&
      (!row.stopped_after_date || saleDate < row.stopped_after_date)
    ) {
      await supabase
        .from("product_rows")
        .update({ stopped_after_date: saleDate })
        .eq("id", rowId);
    }
  },

  async getDailySales(
    date: string,
    viewer: UserProfile,
    branchFilter?: string | null
  ): Promise<DailySalesPayload> {
    const supabase = getAdminClient();
    const [rows, allBranches] = await Promise.all([
      fetchActiveRows(supabase, date),
      this.listBranches(),
    ]);

    let visibleBranches = allBranches;
    if (viewer.role === "user") {
      visibleBranches = allBranches.filter(
        (b) => b.branch_code === viewer.branch_code
      );
    } else if (branchFilter && branchFilter !== "all") {
      visibleBranches = allBranches.filter((b) => b.branch_code === branchFilter);
    }

    const codes = visibleBranches.map((b) => b.branch_code);
    if (codes.length === 0) {
      return {
        date,
        rows,
        branches: [],
        submissions: [],
        entries: [],
        viewerRole: viewer.role,
        viewerBranch: viewer.branch_code,
      };
    }

    const [
      { data: submissions, error: subErr },
      { data: entries, error: entErr },
    ] = await Promise.all([
      supabase
        .from("shift_submissions")
        .select("*")
        .eq("sale_date", date)
        .in("branch_code", codes),
      supabase
        .from("sales_entries")
        .select("*")
        .eq("sale_date", date)
        .in("branch_code", codes),
    ]);
    if (subErr) throw new AppError(subErr.message, 500);
    if (entErr) throw new AppError(entErr.message, 500);

    const namedSubs = await attachNamesSupabase(
      supabase,
      (submissions ?? []) as ShiftSubmission[]
    );

    return {
      date,
      rows,
      branches: visibleBranches,
      submissions: namedSubs,
      entries: (entries ?? []) as SalesEntry[],
      viewerRole: viewer.role,
      viewerBranch: viewer.branch_code,
    };
  },

  async submitShift(input: {
    sale_date: string;
    branch_code: string;
    shift: EditableShiftType;
    entries: EntryInput[];
    user: UserProfile;
  }): Promise<{ submission: ShiftSubmission; totalSubmission: ShiftSubmission | null }> {
    const supabase = getAdminClient();
    const branchCode = input.branch_code.trim();
    if (!branchCode) throw new AppError("กรุณาระบุเลขสาขา", 400);

    const { data: existing } = await supabase
      .from("shift_submissions")
      .select("id")
      .eq("sale_date", input.sale_date)
      .eq("branch_code", branchCode)
      .eq("shift", input.shift)
      .maybeSingle();

    if (existing) {
      throw new AppError(
        "ผลัดนี้ถูกบันทึกแล้ว ไม่สามารถบันทึกซ้ำได้ (กรุณาใช้ปุ่มแก้ไขข้อมูล)",
        409
      );
    }

    await this.ensureBranch(branchCode);

    const { data: allRows } = await supabase
      .from("product_rows")
      .select("id, value_count");
    const metaMap = new Map<string, number>();
    for (const r of (allRows ?? []) as { id: string; value_count: number }[]) {
      metaMap.set(r.id, r.value_count);
    }

    const now = new Date().toISOString();
    const payloads = input.entries
      .filter((e) => metaMap.has(e.row_id))
      .map((e) => ({
        sale_date: input.sale_date,
        branch_code: branchCode,
        shift: input.shift,
        row_id: e.row_id,
        val1: parseNullableNumber(e.val1),
        val2: metaMap.get(e.row_id) === 2 ? parseNullableNumber(e.val2) : null,
        updated_at: now,
      }));

    if (payloads.length > 0) {
      const { error: upsertErr } = await supabase
        .from("sales_entries")
        .upsert(payloads, {
          onConflict: "sale_date,branch_code,shift,row_id",
        });
      if (upsertErr) throw new AppError(upsertErr.message, 500);
    }

    const { data: submission, error: subErr } = await supabase
      .from("shift_submissions")
      .insert({
        sale_date: input.sale_date,
        branch_code: branchCode,
        shift: input.shift,
        submitted_by: input.user.id,
        submitted_at: now,
        updated_at: now,
      })
      .select("*")
      .single();
    if (subErr) throw new AppError(subErr.message, 500);

    let totalSubmission: ShiftSubmission | null = null;
    if (input.shift === "night") {
      totalSubmission = await recalculateTotalSupabase(
        supabase,
        input.sale_date,
        branchCode,
        input.user.id
      );
    }

    const named = await attachNamesSupabase(supabase, [
      submission as ShiftSubmission,
      ...(totalSubmission ? [totalSubmission] : []),
    ]);
    return {
      submission: named[0],
      totalSubmission: named[1] ?? null,
    };
  },

  async updateShift(input: {
    sale_date: string;
    branch_code: string;
    shift: EditableShiftType;
    entries: EntryInput[];
    user: UserProfile;
  }): Promise<{ submission: ShiftSubmission; totalSubmission: ShiftSubmission | null }> {
    const supabase = getAdminClient();
    const branchCode = input.branch_code.trim();

    const { data: existing } = await supabase
      .from("shift_submissions")
      .select("*")
      .eq("sale_date", input.sale_date)
      .eq("branch_code", branchCode)
      .eq("shift", input.shift)
      .maybeSingle();
    if (!existing) {
      throw new AppError("ผลัดนี้ยังไม่ได้บันทึก กรุณากดบันทึกใหม่ก่อนแก้ไข", 404);
    }

    const { data: allRows } = await supabase
      .from("product_rows")
      .select("id, value_count");
    const metaMap = new Map<string, number>();
    for (const r of (allRows ?? []) as { id: string; value_count: number }[]) {
      metaMap.set(r.id, r.value_count);
    }

    const now = new Date().toISOString();
    const payloads = input.entries
      .filter((e) => metaMap.has(e.row_id))
      .map((e) => ({
        sale_date: input.sale_date,
        branch_code: branchCode,
        shift: input.shift,
        row_id: e.row_id,
        val1: parseNullableNumber(e.val1),
        val2: metaMap.get(e.row_id) === 2 ? parseNullableNumber(e.val2) : null,
        updated_at: now,
      }));

    if (payloads.length > 0) {
      const { error: upsertErr } = await supabase
        .from("sales_entries")
        .upsert(payloads, {
          onConflict: "sale_date,branch_code,shift,row_id",
        });
      if (upsertErr) throw new AppError(upsertErr.message, 500);
    }

    const { data: updated, error: subErr } = await supabase
      .from("shift_submissions")
      .update({ updated_by: input.user.id, updated_at: now })
      .eq("id", existing.id)
      .select("*")
      .single();
    if (subErr) throw new AppError(subErr.message, 500);

    const totalSubmission = await recalculateTotalSupabase(
      supabase,
      input.sale_date,
      branchCode,
      input.user.id
    );

    const named = await attachNamesSupabase(supabase, [
      updated as ShiftSubmission,
      ...(totalSubmission ? [totalSubmission] : []),
    ]);
    return {
      submission: named[0],
      totalSubmission: named[1] ?? null,
    };
  },

  async getChartsData(query: ChartsQuery): Promise<ChartsPayload> {
    const supabase = getAdminClient();
    const today = getBangkokToday();
    const maxHistoryDays = maxHistoryDaysForRole(query.viewer.role);

    let effectiveDays = Math.max(1, Math.min(query.days, 90));
    if (maxHistoryDays !== null && effectiveDays > maxHistoryDays) {
      effectiveDays = maxHistoryDays;
    }

    let safeEndDate = query.date;
    if (safeEndDate > today) safeEndDate = today;
    if (maxHistoryDays !== null) {
      const minAllowed = addDays(today, -(maxHistoryDays - 1));
      if (safeEndDate < minAllowed) safeEndDate = minAllowed;
    }

    let startDate = addDays(safeEndDate, -(effectiveDays - 1));
    if (maxHistoryDays !== null) {
      const minAllowed = addDays(today, -(maxHistoryDays - 1));
      if (startDate < minAllowed) startDate = minAllowed;
    }
    effectiveDays = Math.max(1, daysBetween(startDate, safeEndDate) + 1);

    const [
      allBranches,
      availableRows,
      { data: entries, error: entErr },
      { data: subs, error: subErr },
    ] = await Promise.all([
      this.listBranches(),
      fetchActiveRows(supabase, safeEndDate),
      supabase
        .from("sales_entries")
        .select("*")
        .gte("sale_date", startDate)
        .lte("sale_date", safeEndDate),
      supabase
        .from("shift_submissions")
        .select("sale_date, branch_code, shift")
        .gte("sale_date", startDate)
        .lte("sale_date", safeEndDate),
    ]);
    if (entErr) throw new AppError(entErr.message, 500);
    if (subErr) throw new AppError(subErr.message, 500);

    const selectedRow =
      availableRows.find((r) => r.id === query.rowId) ??
      availableRows.find((r) => r.id === "fixed_sales") ??
      availableRows[0];
    const shiftMetricRow =
      availableRows.find((r) => r.id === query.shiftMetricRowId) ??
      availableRows.find((r) => r.id === "fixed_sales") ??
      availableRows[0];

    const subSet = new Set(
      ((subs ?? []) as { sale_date: string; branch_code: string; shift: string }[]).map(
        (s) => `${s.sale_date}:${s.branch_code}:${s.shift}`
      )
    );
    const entryMap = new Map<string, SalesEntry>();
    for (const e of (entries ?? []) as SalesEntry[]) {
      entryMap.set(`${e.sale_date}:${e.branch_code}:${e.shift}:${e.row_id}`, e);
    }

    const shiftComparison: ShiftComparisonPoint[] = allBranches.map((branch) => {
      const m = entryMap.get(
        `${safeEndDate}:${branch.branch_code}:morning:${shiftMetricRow.id}`
      );
      const a = entryMap.get(
        `${safeEndDate}:${branch.branch_code}:afternoon:${shiftMetricRow.id}`
      );
      const n = entryMap.get(
        `${safeEndDate}:${branch.branch_code}:night:${shiftMetricRow.id}`
      );
      const t = entryMap.get(
        `${safeEndDate}:${branch.branch_code}:total:${shiftMetricRow.id}`
      );
      return {
        branch_code: branch.branch_code,
        branch_name: branch.branch_name,
        morning: subSet.has(`${safeEndDate}:${branch.branch_code}:morning`)
          ? m?.val1 ?? null
          : null,
        afternoon: subSet.has(`${safeEndDate}:${branch.branch_code}:afternoon`)
          ? a?.val1 ?? null
          : null,
        night: subSet.has(`${safeEndDate}:${branch.branch_code}:night`)
          ? n?.val1 ?? null
          : null,
        total: t?.val1 ?? sumNullable([m?.val1, a?.val1, n?.val1]),
        morning_val2: m?.val2 ?? null,
        afternoon_val2: a?.val2 ?? null,
        night_val2: n?.val2 ?? null,
        total_val2:
          shiftMetricRow.value_count === 2
            ? t?.val2 ?? sumNullable([m?.val2, a?.val2, n?.val2])
            : null,
      };
    });

    const dailyTotalsForDate: ProductComparisonPoint[] = allBranches.map(
      (branch) => {
        const m = entryMap.get(
          `${safeEndDate}:${branch.branch_code}:morning:fixed_sales`
        );
        const a = entryMap.get(
          `${safeEndDate}:${branch.branch_code}:afternoon:fixed_sales`
        );
        const n = entryMap.get(
          `${safeEndDate}:${branch.branch_code}:night:fixed_sales`
        );
        const t = entryMap.get(
          `${safeEndDate}:${branch.branch_code}:total:fixed_sales`
        );
        return {
          branch_code: branch.branch_code,
          branch_name: branch.branch_name,
          val1: t?.val1 ?? sumNullable([m?.val1, a?.val1, n?.val1]),
          val2: null,
        };
      }
    );

    const dailyTrend: DailyTrendPoint[] = [];
    for (let i = 0; i < effectiveDays; i++) {
      const d = addDays(startDate, i);
      const values: Record<string, number | null> = {};
      for (const branch of allBranches) {
        const t = entryMap.get(`${d}:${branch.branch_code}:total:fixed_sales`);
        const m = entryMap.get(`${d}:${branch.branch_code}:morning:fixed_sales`);
        const a = entryMap.get(`${d}:${branch.branch_code}:afternoon:fixed_sales`);
        const n = entryMap.get(`${d}:${branch.branch_code}:night:fixed_sales`);
        values[branch.branch_code] =
          t?.val1 ?? sumNullable([m?.val1, a?.val1, n?.val1]);
      }
      dailyTrend.push({
        date: d,
        label: formatThaiDateShort(d),
        values,
      });
    }

    const productComparison: ProductComparisonPoint[] = allBranches.map(
      (branch) => {
        if (query.shift === "total") {
          const t = entryMap.get(
            `${safeEndDate}:${branch.branch_code}:total:${selectedRow.id}`
          );
          const m = entryMap.get(
            `${safeEndDate}:${branch.branch_code}:morning:${selectedRow.id}`
          );
          const a = entryMap.get(
            `${safeEndDate}:${branch.branch_code}:afternoon:${selectedRow.id}`
          );
          const n = entryMap.get(
            `${safeEndDate}:${branch.branch_code}:night:${selectedRow.id}`
          );
          return {
            branch_code: branch.branch_code,
            branch_name: branch.branch_name,
            val1: t?.val1 ?? sumNullable([m?.val1, a?.val1, n?.val1]),
            val2:
              selectedRow.value_count === 2
                ? t?.val2 ?? sumNullable([m?.val2, a?.val2, n?.val2])
                : null,
          };
        }
        const entry = entryMap.get(
          `${safeEndDate}:${branch.branch_code}:${query.shift}:${selectedRow.id}`
        );
        return {
          branch_code: branch.branch_code,
          branch_name: branch.branch_name,
          val1: entry?.val1 ?? null,
          val2: selectedRow.value_count === 2 ? entry?.val2 ?? null : null,
        };
      }
    );

    return {
      date: safeEndDate,
      startDate,
      endDate: safeEndDate,
      effectiveDays,
      maxHistoryDays,
      selectedRow,
      shiftMetricRow,
      selectedShift: query.shift,
      availableRows,
      branches: allBranches,
      shiftComparison,
      dailyTotalsForDate,
      dailyTrend,
      productComparison,
    };
  },

  async getSheetData(date: string, viewer: UserProfile): Promise<SheetPayload> {
    const supabase = getAdminClient();
    const today = getBangkokToday();
    const maxHistoryDays = viewer.role === "admin" ? null : 30;

    if (viewer.role === "fc") {
      const minDate = addDays(today, -29);
      if (date < minDate) {
        throw new AppError("สิทธิ์ FC สามารถดูย้อนหลังได้สูงสุด 1 เดือน (30 วัน)", 403);
      }
    }

    const [
      branches,
      rows,
      { data: submissions, error: subErr },
      { data: entries, error: entErr },
    ] = await Promise.all([
      this.listBranches(),
      fetchActiveRows(supabase, date),
      supabase.from("shift_submissions").select("*").eq("sale_date", date),
      supabase.from("sales_entries").select("*").eq("sale_date", date),
    ]);
    if (subErr) throw new AppError(subErr.message, 500);
    if (entErr) throw new AppError(entErr.message, 500);

    const namedSubs = await attachNamesSupabase(
      supabase,
      (submissions ?? []) as ShiftSubmission[]
    );

    const availableDates: string[] = [];
    for (let i = 0; i < 30; i++) {
      availableDates.push(addDays(today, -i));
    }

    const googleSheetsConfigured = Boolean(
      process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
        process.env.GOOGLE_PRIVATE_KEY &&
        process.env.GOOGLE_SPREADSHEET_ID
    );

    return {
      date,
      branches,
      rows,
      submissions: namedSubs,
      entries: (entries ?? []) as SalesEntry[],
      availableDates,
      maxHistoryDays,
      googleSheetsConfigured,
    };
  },
};
