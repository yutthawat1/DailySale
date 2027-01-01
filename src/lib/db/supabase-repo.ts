import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  CACHE_KEYS,
  CACHE_TTL,
  getCached,
  invalidateBranchCaches,
  invalidateRowCaches,
  invalidateSalesDataCaches,
  invalidateUserCaches,
  setCached,
} from "../cache";
import {
  AUTO_RETENTION_SCHEDULE_LABEL,
  FIXED_ROW_IDS,
  MIN_RETENTION_DAYS,
  addDays,
  compareBranchCodes,
  daysBetween,
  estimateStorageKb,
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
  RetentionCleanupPreview,
  RetentionCleanupResult,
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
let cachedAnonClient: SupabaseClient | null = null;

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
  if (cachedAnonClient) return cachedAnonClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new AppError("Supabase environment variables are not configured", 500);
  }
  cachedAnonClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      flowType: "implicit",
    },
  });
  return cachedAnonClient;
}

function normalizeProfile(row: UserProfile): UserProfile {
  if (row.position === "ผู้จัดการร้าน" && row.role === "user") {
    return { ...row, role: "mg" };
  }
  return row;
}

function isRoleCheckConstraintError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? "").toLowerCase();
  return (
    err.code === "23514" &&
    (msg.includes("profiles_role_check") || msg.includes("role"))
  );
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

async function getAllProductRowsCached(
  supabase: SupabaseClient
): Promise<ProductRow[]> {
  const cached = getCached<ProductRow[]>(CACHE_KEYS.rowsAll);
  if (cached) return cached;

  const { data, error } = await supabase.from("product_rows").select("*");
  if (error) throw new AppError(error.message, 500);
  return setCached(
    CACHE_KEYS.rowsAll,
    (data ?? []) as ProductRow[],
    CACHE_TTL.META_MS
  );
}

function filterActiveRows(
  allRows: ProductRow[],
  overrides: DailySheetRow[],
  date: string
): ProductRow[] {
  const ovMap = new Map<string, DailySheetRow>();
  for (const ov of overrides) {
    ovMap.set(ov.row_id, ov);
  }

  const active = allRows.filter((row) => {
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

async function fetchActiveRows(
  supabase: SupabaseClient,
  date: string
): Promise<ProductRow[]> {
  const [allRows, { data: overrides, error: ovErr }] = await Promise.all([
    getAllProductRowsCached(supabase),
    supabase.from("daily_sheet_rows").select("*").eq("sale_date", date),
  ]);
  if (ovErr) throw new AppError(ovErr.message, 500);
  return filterActiveRows(allRows, (overrides ?? []) as DailySheetRow[], date);
}

async function getUserNameMapCached(
  supabase: SupabaseClient
): Promise<Map<string, string>> {
  const cached = getCached<Map<string, string>>(CACHE_KEYS.userNames);
  if (cached) return cached;

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name");
  const nameMap = new Map<string, string>();
  for (const p of (profiles ?? []) as { id: string; full_name: string }[]) {
    nameMap.set(p.id, p.full_name);
  }
  return setCached(CACHE_KEYS.userNames, nameMap, CACHE_TTL.META_MS);
}

async function attachNamesSupabase(
  supabase: SupabaseClient,
  submissions: ShiftSubmission[]
): Promise<ShiftSubmission[]> {
  if (submissions.length === 0) return [];
  const nameMap = await getUserNameMapCached(supabase);
  return submissions.map((s) => ({
    ...s,
    submitted_by_name: s.submitted_by ? nameMap.get(s.submitted_by) ?? null : null,
    updated_by_name: s.updated_by ? nameMap.get(s.updated_by) ?? null : null,
  }));
}

async function recalculateTotalSupabase(
  supabase: SupabaseClient,
  saleDate: string,
  branchCode: string,
  userId: string,
  skipNightCheck = false
): Promise<ShiftSubmission | null> {
  if (!skipNightCheck) {
    const { data: nightSub } = await supabase
      .from("shift_submissions")
      .select("id")
      .eq("sale_date", saleDate)
      .eq("branch_code", branchCode)
      .eq("shift", "night")
      .maybeSingle();

    if (!nightSub) return null;
  }

  const [allRows, { data: overrides, error: ovErr }, { data: shiftEntries, error: entErr }] =
    await Promise.all([
      getAllProductRowsCached(supabase),
      supabase.from("daily_sheet_rows").select("*").eq("sale_date", saleDate),
      supabase
        .from("sales_entries")
        .select("*")
        .eq("sale_date", saleDate)
        .eq("branch_code", branchCode)
        .in("shift", ["morning", "afternoon", "night"]),
    ]);
  if (ovErr) throw new AppError(ovErr.message, 500);
  if (entErr) throw new AppError(entErr.message, 500);

  const activeRows = filterActiveRows(
    allRows,
    (overrides ?? []) as DailySheetRow[],
    saleDate
  );

  const rowMeta = new Map<string, number>();
  for (const r of allRows) {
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

  const upsertTotalEntries =
    totalPayloads.length > 0
      ? supabase.from("sales_entries").upsert(totalPayloads, {
          onConflict: "sale_date,branch_code,shift,row_id",
        })
      : Promise.resolve({ error: null });

  const upsertTotalSubmission = supabase
    .from("shift_submissions")
    .upsert(
      {
        sale_date: saleDate,
        branch_code: branchCode,
        shift: "total",
        submitted_by: userId,
        submitted_at: now,
        updated_by: userId,
        updated_at: now,
      },
      { onConflict: "sale_date,branch_code,shift" }
    )
    .select("*")
    .single();

  const [entRes, subRes] = await Promise.all([
    upsertTotalEntries,
    upsertTotalSubmission,
  ]);
  if (entRes.error) throw new AppError(entRes.error.message, 500);
  if (subRes.error) throw new AppError(subRes.error.message, 500);
  return subRes.data as ShiftSubmission;
}

interface ChartsWindowCache {
  startDate: string;
  endDate: string;
  effectiveDays: number;
  branches: Branch[];
  availableRows: ProductRow[];
  dateEntries: SalesEntry[];
  dateSubs: Set<string>;
  trendMap: Map<string, number | null>;
}

export const supabaseRepo: DataRepository = {
  async findUserByEmail(email: string): Promise<UserProfile | null> {
    const supabase = getAdminClient();
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("email", email.trim().toLowerCase())
      .maybeSingle();
    return data ? normalizeProfile(data as UserProfile) : null;
  },

  async findUserById(id: string): Promise<UserProfile | null> {
    const cached = getCached<UserProfile | null>(CACHE_KEYS.user(id));
    if (cached !== undefined) return cached;

    const supabase = getAdminClient();
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    const profile = data ? normalizeProfile(data as UserProfile) : null;
    return setCached(CACHE_KEYS.user(id), profile, CACHE_TTL.USER_MS);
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
    const user = profile ? normalizeProfile(profile as UserProfile) : null;
    if (user) {
      setCached(CACHE_KEYS.user(user.id), user, CACHE_TTL.USER_MS);
    }
    return user;
  },

  async hasAnyFC(): Promise<boolean> {
    const cached = getCached<boolean>(CACHE_KEYS.fcExists);
    if (cached !== undefined) return cached;

    const supabase = getAdminClient();
    const { count } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "fc")
      .eq("is_banned", false);
    return setCached(CACHE_KEYS.fcExists, (count ?? 0) > 0, CACHE_TTL.META_MS);
  },

  async listUsers(): Promise<UserProfile[]> {
    const supabase = getAdminClient();
    const { data, error } = await supabase.from("profiles").select("*");
    if (error) throw new AppError(error.message, 500);
    const rank = { admin: 0, fc: 1, mg: 2, user: 3 };
    return ((data ?? []) as UserProfile[])
      .map(normalizeProfile)
      .sort((a, b) => {
        if (rank[a.role] !== rank[b.role]) return rank[a.role] - rank[b.role];
        return a.full_name.localeCompare(b.full_name, "th");
      });
  },

  async createUser(input: CreateUserInput): Promise<UserProfile> {
    const supabase = getAdminClient();
    const email = input.email.trim().toLowerCase();
    const normalizedBranchCode = input.branch_code
      ? input.branch_code.trim() || null
      : null;

    if (normalizedBranchCode) {
      const branches = await this.listBranches();
      if (!branches.some((b) => b.branch_code === normalizedBranchCode)) {
        await this.ensureBranch(normalizedBranchCode);
      }
    }

    // Check if an existing auth.users trigger (handle_new_user) would reject Admin or 2nd FC
    const isPrivilegedBypass =
      input.position === "Admin" ||
      (input.position === "FC" && (await this.hasAnyFC()));

    const userMetadata: Record<string, string> = {
      full_name: input.full_name.trim(),
    };
    if (!isPrivilegedBypass) {
      userMetadata.position = input.position;
    }
    if (normalizedBranchCode) {
      userMetadata.branch_code = normalizedBranchCode;
    }

    const { data: authData, error: authErr } =
      await supabase.auth.admin.createUser({
        email,
        password: input.password,
        email_confirm: true,
        user_metadata: userMetadata,
      });
    if (authErr || !authData.user) {
      const status = authErr?.message?.toLowerCase().includes("already") ? 409 : 400;
      throw new AppError(authErr?.message ?? "ไม่สามารถสร้างผู้ใช้ได้", status);
    }

    const profilePayload = {
      id: authData.user.id,
      full_name: input.full_name.trim(),
      email,
      position: input.position,
      role: input.role,
      branch_code: normalizedBranchCode,
      is_banned: false,
      updated_at: new Date().toISOString(),
    };

    let { data: profile, error: profErr } = await supabase
      .from("profiles")
      .upsert(profilePayload, { onConflict: "id" })
      .select("*")
      .single();

    if (
      profErr &&
      input.role === "mg" &&
      isRoleCheckConstraintError(profErr)
    ) {
      const retry = await supabase
        .from("profiles")
        .upsert({ ...profilePayload, role: "user" }, { onConflict: "id" })
        .select("*")
        .single();
      profile = retry.data;
      profErr = retry.error;
    }

    if (profErr) {
      await supabase.auth.admin.deleteUser(authData.user.id);
      throw new AppError(profErr.message, 500);
    }
    const created = normalizeProfile(profile as UserProfile);
    invalidateUserCaches(created.id);
    setCached(CACHE_KEYS.user(created.id), created, CACHE_TTL.USER_MS);
    return created;
  },

  async updateUser(id: string, input: UpdateUserInput): Promise<UserProfile> {
    const supabase = getAdminClient();
    if (input.branch_code) {
      const branches = await this.listBranches();
      if (!branches.some((b) => b.branch_code === input.branch_code!.trim())) {
        await this.ensureBranch(input.branch_code);
      }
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

    let { data, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (
      error &&
      input.role === "mg" &&
      isRoleCheckConstraintError(error)
    ) {
      const retry = await supabase
        .from("profiles")
        .update({ ...updates, role: "user" })
        .eq("id", id)
        .select("*")
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) throw new AppError(error.message, 500);
    const updated = normalizeProfile(data as UserProfile);
    invalidateUserCaches(id);
    setCached(CACHE_KEYS.user(id), updated, CACHE_TTL.USER_MS);
    return updated;
  },

  async deleteUser(id: string): Promise<void> {
    const supabase = getAdminClient();
    const { error } = await supabase.auth.admin.deleteUser(id);
    if (error) throw new AppError(error.message, 500);
    invalidateUserCaches(id);
  },

  async requestPasswordReset(
    email: string,
    redirectTo: string
  ): Promise<{ mode: "email" | "demo"; demoResetUrl?: string }> {
    const normalized = email.trim().toLowerCase();
    const user = await this.findUserByEmail(normalized);
    if (!user) {
      throw new AppError("ไม่พบบัญชี Gmail นี้ในระบบ", 404);
    }
    if (user.is_banned) {
      throw new AppError(
        "บัญชีนี้ถูกระงับการใช้งาน ไม่สามารถรีเซ็ตรหัสผ่านได้ กรุณาติดต่อ Admin",
        403
      );
    }

    const anon = getAnonClient();
    const { error } = await anon.auth.resetPasswordForEmail(normalized, {
      redirectTo,
    });
    if (error) {
      const msg = (error.message ?? "").toLowerCase();
      if (error.status === 429 || msg.includes("rate limit")) {
        throw new AppError(
          "ส่งคำขอรีเซ็ตรหัสผ่านบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง หรือติดต่อ Admin",
          429
        );
      }
      throw new AppError(error.message, 400);
    }

    return { mode: "email" };
  },

  async completePasswordReset(input: {
    access_token?: string;
    token_hash?: string;
    code?: string;
    email?: string;
    otp?: string;
    demo_token?: string;
    new_password: string;
  }): Promise<{ email: string }> {
    if (!input.new_password || input.new_password.length < 6) {
      throw new AppError("รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร", 400);
    }

    const supabase = getAdminClient();
    const anon = getAnonClient();
    let userId: string | null = null;

    if (input.access_token) {
      const { data, error } = await supabase.auth.getUser(input.access_token);
      if (error || !data.user) {
        throw new AppError(
          "ลิงก์รีเซ็ตรหัสผ่านหมดอายุหรือไม่ถูกต้อง กรุณาขอลิงก์ใหม่อีกครั้ง",
          400
        );
      }
      userId = data.user.id;
    } else if (input.token_hash) {
      const { data, error } = await anon.auth.verifyOtp({
        token_hash: input.token_hash,
        type: "recovery",
      });
      if (error || !data.user) {
        throw new AppError(
          "ลิงก์รีเซ็ตรหัสผ่านหมดอายุหรือไม่ถูกต้อง กรุณาขอลิงก์ใหม่อีกครั้ง",
          400
        );
      }
      userId = data.user.id;
    } else if (input.email && input.otp) {
      const { data, error } = await anon.auth.verifyOtp({
        email: input.email.trim().toLowerCase(),
        token: input.otp.trim(),
        type: "recovery",
      });
      if (error || !data.user) {
        throw new AppError(
          "รหัสยืนยัน (OTP) ไม่ถูกต้องหรือหมดอายุ กรุณาตรวจสอบอีเมลหรือขอรหัสใหม่อีกครั้ง",
          400
        );
      }
      userId = data.user.id;
    } else if (input.code) {
      const { data, error } = await anon.auth.exchangeCodeForSession(input.code);
      if (error || !data.user) {
        throw new AppError(
          "ลิงก์รีเซ็ตรหัสผ่าน (code) หมดอายุหรือไม่สามารถยืนยันได้ กรุณาขอลิงก์ใหม่อีกครั้งหรือกรอกรหัส OTP แทน",
          400
        );
      }
      userId = data.user.id;
    } else {
      throw new AppError(
        "ไม่พบโทเค็นยืนยันตัวตน กรุณาเปิดลิงก์จากอีเมลใหม่อีกครั้งหรือกรอกรหัส OTP",
        400
      );
    }

    const profile = await this.findUserById(userId);
    if (!profile) {
      throw new AppError("ไม่พบบัญชีผู้ใช้งานนี้ในระบบ", 404);
    }
    if (profile.is_banned) {
      throw new AppError(
        "บัญชีนี้ถูกระงับการใช้งาน ไม่สามารถเปลี่ยนรหัสผ่านได้ กรุณาติดต่อ Admin",
        403
      );
    }

    const { error: updErr } = await supabase.auth.admin.updateUserById(userId, {
      password: input.new_password,
    });
    if (updErr) {
      throw new AppError(updErr.message, 400);
    }

    invalidateUserCaches(userId);
    return { email: profile.email };
  },

  async listBranches(): Promise<Branch[]> {
    const cached = getCached<Branch[]>(CACHE_KEYS.branchesActive);
    if (cached) return cached;

    const supabase = getAdminClient();
    const { data, error } = await supabase
      .from("branches")
      .select("*")
      .eq("is_active", true);
    if (error) throw new AppError(error.message, 500);
    const sorted = ((data ?? []) as Parameters<typeof normalizeBranchRow>[0][])
      .map(normalizeBranchRow)
      .sort((a, b) => compareBranchCodes(a.branch_code, b.branch_code));
    return setCached(CACHE_KEYS.branchesActive, sorted, CACHE_TTL.META_MS);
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
        invalidateBranchCaches();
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
    invalidateBranchCaches();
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
    invalidateBranchCaches();
  },

  async getActiveRowsForDate(date: string): Promise<ProductRow[]> {
    return fetchActiveRows(getAdminClient(), date);
  },

  async createCustomRow(input: {
    name: string;
    sale_date: string;
    carry_over: boolean;
    value_count: 1 | 2;
    unit1: string;
    unit2: string | null;
    created_by: string;
  }): Promise<ProductRow> {
    const supabase = getAdminClient();
    const trimmedName = input.name.trim();
    if (!trimmedName) throw new AppError("กรุณากรอกชื่อสินค้า", 400);

    const allRows = await getAllProductRowsCached(supabase);
    const maxOrder = allRows.reduce(
      (max, r) => Math.max(max, r.sort_order),
      100
    );
    const id = `custom_${crypto.randomUUID().slice(0, 8)}`;

    const { data: row, error } = await supabase
      .from("product_rows")
      .insert({
        id,
        name: trimmedName,
        is_fixed: false,
        value_count: input.value_count,
        unit1: input.unit1,
        unit2: input.unit2,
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

    invalidateRowCaches();
    return row as ProductRow;
  },

  async updateCustomRow(
    rowId: string,
    input: {
      name?: string;
      value_count?: 1 | 2;
      unit1?: string;
      unit2?: string | null;
      carry_over?: boolean;
    }
  ): Promise<ProductRow> {
    if (FIXED_ROW_IDS.has(rowId)) {
      throw new AppError("ไม่สามารถแก้ไขแถวสินค้ามาตรฐานได้", 400);
    }
    const supabase = getAdminClient();
    const allRows = await getAllProductRowsCached(supabase);
    const row = allRows.find((r) => r.id === rowId);
    if (!row) throw new AppError("ไม่พบแถวสินค้านี้", 404);
    if (row.is_fixed) {
      throw new AppError("ไม่สามารถแก้ไขแถวสินค้ามาตรฐานได้", 400);
    }

    const updates: Record<string, unknown> = {};
    if (input.name !== undefined) {
      const trimmed = input.name.trim();
      if (!trimmed) throw new AppError("กรุณากรอกชื่อสินค้า", 400);
      updates.name = trimmed;
    }
    if (input.value_count !== undefined) updates.value_count = input.value_count;
    if (input.unit1 !== undefined) updates.unit1 = input.unit1;
    if (input.unit2 !== undefined) updates.unit2 = input.unit2;
    if (input.carry_over !== undefined) updates.carry_over = input.carry_over;

    const { data: updated, error } = await supabase
      .from("product_rows")
      .update(updates)
      .eq("id", rowId)
      .select("*")
      .single();
    if (error) throw new AppError(error.message, 500);

    invalidateRowCaches();
    return updated as ProductRow;
  },

  async deleteCustomRowForDate(rowId: string, saleDate: string): Promise<void> {
    if (FIXED_ROW_IDS.has(rowId)) {
      throw new AppError("ไม่สามารถลบแถวสินค้ามาตรฐานได้", 400);
    }
    const supabase = getAdminClient();
    const allRows = await getAllProductRowsCached(supabase);
    const row = allRows.find((r) => r.id === rowId);
    if (!row) throw new AppError("ไม่พบแถวสินค้านี้", 404);
    if (row.is_fixed) throw new AppError("ไม่สามารถลบแถวสินค้ามาตรฐานได้", 400);

    const ops: PromiseLike<unknown>[] = [
      supabase.from("daily_sheet_rows").upsert({
        sale_date: saleDate,
        row_id: rowId,
        is_deleted: true,
        sort_order: row.sort_order,
      }),
    ];

    if (
      row.carry_over &&
      (!row.stopped_after_date || saleDate < row.stopped_after_date)
    ) {
      ops.push(
        supabase
          .from("product_rows")
          .update({ stopped_after_date: saleDate })
          .eq("id", rowId)
      );
    }

    await Promise.all(ops);
    invalidateRowCaches();
  },

  async getDailySales(
    date: string,
    viewer: UserProfile,
    branchFilter?: string | null
  ): Promise<DailySalesPayload> {
    const scope =
      viewer.role === "user"
        ? `b:${viewer.branch_code ?? ""}`
        : branchFilter && branchFilter !== "all"
          ? `b:${branchFilter}`
          : "all";
    const cacheKey = CACHE_KEYS.daily(date, scope);
    const cached = getCached<DailySalesPayload>(cacheKey);
    if (cached) {
      return {
        ...cached,
        viewerRole: viewer.role,
        viewerBranch: viewer.branch_code,
      };
    }

    const supabase = getAdminClient();
    const [allRows, allBranches] = await Promise.all([
      getAllProductRowsCached(supabase),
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
    const today = getBangkokToday();
    const dailyTtl =
      date < today ? CACHE_TTL.HISTORICAL_DATA_MS : CACHE_TTL.DATA_MS;
    if (codes.length === 0) {
      const { data: overrides, error: ovErr } = await supabase
        .from("daily_sheet_rows")
        .select("sale_date, row_id, is_deleted, sort_order")
        .eq("sale_date", date);
      if (ovErr) throw new AppError(ovErr.message, 500);
      return {
        date,
        rows: filterActiveRows(allRows, (overrides ?? []) as DailySheetRow[], date),
        branches: [],
        submissions: [],
        entries: [],
        viewerRole: viewer.role,
        viewerBranch: viewer.branch_code,
      };
    }

    const [
      { data: overrides, error: ovErr },
      { data: submissions, error: subErr },
      { data: entries, error: entErr },
    ] = await Promise.all([
      supabase
        .from("daily_sheet_rows")
        .select("sale_date, row_id, is_deleted, sort_order")
        .eq("sale_date", date),
      supabase
        .from("shift_submissions")
        .select("*")
        .eq("sale_date", date)
        .in("branch_code", codes),
      supabase
        .from("sales_entries")
        .select("sale_date, branch_code, shift, row_id, val1, val2")
        .eq("sale_date", date)
        .in("branch_code", codes),
    ]);
    if (ovErr) throw new AppError(ovErr.message, 500);
    if (subErr) throw new AppError(subErr.message, 500);
    if (entErr) throw new AppError(entErr.message, 500);

    const rows = filterActiveRows(
      allRows,
      (overrides ?? []) as DailySheetRow[],
      date
    );
    const namedSubs = await attachNamesSupabase(
      supabase,
      (submissions ?? []) as ShiftSubmission[]
    );
    const compactEntries = ((entries ?? []) as SalesEntry[]).filter(
      (e) => e.val1 !== null || e.val2 !== null
    );

    const payload: DailySalesPayload = {
      date,
      rows,
      branches: visibleBranches,
      submissions: namedSubs,
      entries: compactEntries,
      viewerRole: viewer.role,
      viewerBranch: viewer.branch_code,
    };
    return setCached(cacheKey, payload, dailyTtl);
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

    const [{ data: existing }, allRows, allBranches] = await Promise.all([
      supabase
        .from("shift_submissions")
        .select("id")
        .eq("sale_date", input.sale_date)
        .eq("branch_code", branchCode)
        .eq("shift", input.shift)
        .maybeSingle(),
      getAllProductRowsCached(supabase),
      this.listBranches(),
    ]);

    if (existing) {
      throw new AppError(
        "ผลัดนี้ถูกบันทึกแล้ว ไม่สามารถบันทึกซ้ำได้ (กรุณาใช้ปุ่มแก้ไขข้อมูล)",
        409
      );
    }

    if (!allBranches.some((b) => b.branch_code === branchCode)) {
      await this.ensureBranch(branchCode);
    }

    const metaMap = new Map<string, number>();
    for (const r of allRows) {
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

    const [entRes, subRes] = await Promise.all([
      payloads.length > 0
        ? supabase.from("sales_entries").upsert(payloads, {
            onConflict: "sale_date,branch_code,shift,row_id",
          })
        : Promise.resolve({ error: null }),
      supabase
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
        .single(),
    ]);
    if (entRes.error) throw new AppError(entRes.error.message, 500);
    if (subRes.error) throw new AppError(subRes.error.message, 500);

    let totalSubmission: ShiftSubmission | null = null;
    if (input.shift === "night") {
      totalSubmission = await recalculateTotalSupabase(
        supabase,
        input.sale_date,
        branchCode,
        input.user.id,
        true
      );
    }

    invalidateSalesDataCaches(input.sale_date);

    return {
      submission: {
        ...(subRes.data as ShiftSubmission),
        submitted_by_name: input.user.full_name,
        updated_by_name: null,
      },
      totalSubmission: totalSubmission
        ? {
            ...totalSubmission,
            submitted_by_name: input.user.full_name,
            updated_by_name: input.user.full_name,
          }
        : null,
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

    const [{ data: existing }, allRows] = await Promise.all([
      supabase
        .from("shift_submissions")
        .select("*")
        .eq("sale_date", input.sale_date)
        .eq("branch_code", branchCode)
        .eq("shift", input.shift)
        .maybeSingle(),
      getAllProductRowsCached(supabase),
    ]);
    if (!existing) {
      throw new AppError("ผลัดนี้ยังไม่ได้บันทึก กรุณากดบันทึกใหม่ก่อนแก้ไข", 404);
    }

    const metaMap = new Map<string, number>();
    for (const r of allRows) {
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

    const [entRes, subRes] = await Promise.all([
      payloads.length > 0
        ? supabase.from("sales_entries").upsert(payloads, {
            onConflict: "sale_date,branch_code,shift,row_id",
          })
        : Promise.resolve({ error: null }),
      supabase
        .from("shift_submissions")
        .update({ updated_by: input.user.id, updated_at: now })
        .eq("id", existing.id)
        .select("*")
        .single(),
    ]);
    if (entRes.error) throw new AppError(entRes.error.message, 500);
    if (subRes.error) throw new AppError(subRes.error.message, 500);

    const totalSubmission = await recalculateTotalSupabase(
      supabase,
      input.sale_date,
      branchCode,
      input.user.id,
      input.shift === "night"
    );

    invalidateSalesDataCaches(input.sale_date);

    return {
      submission: {
        ...(subRes.data as ShiftSubmission),
        updated_by_name: input.user.full_name,
      },
      totalSubmission: totalSubmission
        ? {
            ...totalSubmission,
            updated_by_name: input.user.full_name,
          }
        : null,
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

    const cacheKey = CACHE_KEYS.charts(safeEndDate, effectiveDays);
    let win = getCached<ChartsWindowCache>(cacheKey);

    if (!win) {
      const [
        allBranches,
        allRows,
        { data: overrides, error: ovErr },
        { data: dateEntriesRaw, error: dayEntErr },
        { data: trendEntriesRaw, error: trendErr },
        { data: dateSubsRaw, error: subErr },
      ] = await Promise.all([
        this.listBranches(),
        getAllProductRowsCached(supabase),
        supabase
          .from("daily_sheet_rows")
          .select("sale_date, row_id, is_deleted, sort_order")
          .eq("sale_date", safeEndDate),
        supabase
          .from("sales_entries")
          .select("sale_date, branch_code, shift, row_id, val1, val2")
          .eq("sale_date", safeEndDate),
        startDate < safeEndDate
          ? supabase
              .from("sales_entries")
              .select("sale_date, branch_code, shift, val1")
              .eq("row_id", "fixed_sales")
              .gte("sale_date", startDate)
              .lt("sale_date", safeEndDate)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from("shift_submissions")
          .select("branch_code, shift")
          .eq("sale_date", safeEndDate),
      ]);
      if (ovErr) throw new AppError(ovErr.message, 500);
      if (dayEntErr) throw new AppError(dayEntErr.message, 500);
      if (trendErr) throw new AppError(trendErr.message, 500);
      if (subErr) throw new AppError(subErr.message, 500);

      const availableRows = filterActiveRows(
        allRows,
        (overrides ?? []) as DailySheetRow[],
        safeEndDate
      );
      const dateEntries = ((dateEntriesRaw ?? []) as SalesEntry[]).filter(
        (e) => e.val1 !== null || e.val2 !== null
      );
      const dateSubs = new Set(
        ((dateSubsRaw ?? []) as { branch_code: string; shift: string }[]).map(
          (s) => `${s.branch_code}:${s.shift}`
        )
      );

      // Build compact fixed_sales trend map across [startDate..safeEndDate]
      const trendMap = new Map<string, number | null>();
      for (const e of (trendEntriesRaw ?? []) as {
        sale_date: string;
        branch_code: string;
        shift: string;
        val1: number | null;
      }[]) {
        trendMap.set(`${e.sale_date}:${e.branch_code}:${e.shift}`, e.val1);
      }
      for (const e of dateEntries) {
        if (e.row_id === "fixed_sales") {
          trendMap.set(`${e.sale_date}:${e.branch_code}:${e.shift}`, e.val1);
        }
      }

      win = setCached<ChartsWindowCache>(
        cacheKey,
        {
          startDate,
          endDate: safeEndDate,
          effectiveDays,
          branches: allBranches,
          availableRows,
          dateEntries,
          dateSubs,
          trendMap,
        },
        safeEndDate < today ? CACHE_TTL.HISTORICAL_DATA_MS : CACHE_TTL.DATA_MS
      );
    }

    const selectedRow =
      win.availableRows.find((r) => r.id === query.rowId) ??
      win.availableRows.find((r) => r.id === "fixed_sales") ??
      win.availableRows[0];
    const shiftMetricRow =
      win.availableRows.find((r) => r.id === query.shiftMetricRowId) ??
      win.availableRows.find((r) => r.id === "fixed_sales") ??
      win.availableRows[0];

    const dateEntryMap = new Map<string, SalesEntry>();
    for (const e of win.dateEntries) {
      dateEntryMap.set(`${e.branch_code}:${e.shift}:${e.row_id}`, e);
    }

    const shiftComparison: ShiftComparisonPoint[] = win.branches.map((branch) => {
      const m = dateEntryMap.get(`${branch.branch_code}:morning:${shiftMetricRow.id}`);
      const a = dateEntryMap.get(`${branch.branch_code}:afternoon:${shiftMetricRow.id}`);
      const n = dateEntryMap.get(`${branch.branch_code}:night:${shiftMetricRow.id}`);
      const t = dateEntryMap.get(`${branch.branch_code}:total:${shiftMetricRow.id}`);
      return {
        branch_code: branch.branch_code,
        branch_name: branch.branch_name,
        morning: win.dateSubs.has(`${branch.branch_code}:morning`)
          ? m?.val1 ?? null
          : null,
        afternoon: win.dateSubs.has(`${branch.branch_code}:afternoon`)
          ? a?.val1 ?? null
          : null,
        night: win.dateSubs.has(`${branch.branch_code}:night`)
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

    const dailyTotalsForDate: ProductComparisonPoint[] = win.branches.map(
      (branch) => {
        const m = dateEntryMap.get(`${branch.branch_code}:morning:fixed_sales`);
        const a = dateEntryMap.get(`${branch.branch_code}:afternoon:fixed_sales`);
        const n = dateEntryMap.get(`${branch.branch_code}:night:fixed_sales`);
        const t = dateEntryMap.get(`${branch.branch_code}:total:fixed_sales`);
        return {
          branch_code: branch.branch_code,
          branch_name: branch.branch_name,
          val1: t?.val1 ?? sumNullable([m?.val1, a?.val1, n?.val1]),
          val2: null,
        };
      }
    );

    const dailyTrend: DailyTrendPoint[] = [];
    for (let i = 0; i < win.effectiveDays; i++) {
      const d = addDays(win.startDate, i);
      const values: Record<string, number | null> = {};
      for (const branch of win.branches) {
        const t = win.trendMap.get(`${d}:${branch.branch_code}:total`);
        const m = win.trendMap.get(`${d}:${branch.branch_code}:morning`);
        const a = win.trendMap.get(`${d}:${branch.branch_code}:afternoon`);
        const n = win.trendMap.get(`${d}:${branch.branch_code}:night`);
        values[branch.branch_code] = t ?? sumNullable([m, a, n]);
      }
      dailyTrend.push({
        date: d,
        label: formatThaiDateShort(d),
        values,
      });
    }

    const productComparison: ProductComparisonPoint[] = win.branches.map(
      (branch) => {
        if (query.shift === "total") {
          const t = dateEntryMap.get(`${branch.branch_code}:total:${selectedRow.id}`);
          const m = dateEntryMap.get(`${branch.branch_code}:morning:${selectedRow.id}`);
          const a = dateEntryMap.get(`${branch.branch_code}:afternoon:${selectedRow.id}`);
          const n = dateEntryMap.get(`${branch.branch_code}:night:${selectedRow.id}`);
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
        const entry = dateEntryMap.get(
          `${branch.branch_code}:${query.shift}:${selectedRow.id}`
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
      date: win.endDate,
      startDate: win.startDate,
      endDate: win.endDate,
      effectiveDays: win.effectiveDays,
      maxHistoryDays,
      selectedRow,
      shiftMetricRow,
      selectedShift: query.shift,
      availableRows: win.availableRows,
      branches: win.branches,
      shiftComparison,
      dailyTotalsForDate,
      dailyTrend,
      productComparison,
      dateEntries: win.dateEntries,
    };
  },

  async getSheetData(date: string, viewer: UserProfile): Promise<SheetPayload> {
    const today = getBangkokToday();
    const maxHistoryDays = maxHistoryDaysForRole(viewer.role);

    if (maxHistoryDays !== null) {
      const minDate = addDays(today, -(maxHistoryDays - 1));
      if (date < minDate) {
        throw new AppError(
          viewer.role === "mg"
            ? "สิทธิ์ MG สามารถดูย้อนหลังได้สูงสุด 7 วัน (1 สัปดาห์)"
            : "สิทธิ์ FC สามารถดูย้อนหลังได้สูงสุด 1 เดือน (30 วัน)",
          403
        );
      }
    }

    const visibleDaysCount = maxHistoryDays ?? 30;
    const cacheKey = CACHE_KEYS.sheet(date);
    const cached = getCached<SheetPayload>(cacheKey);
    if (cached) {
      return {
        ...cached,
        availableDates: cached.availableDates.slice(0, visibleDaysCount),
        maxHistoryDays,
      };
    }

    const supabase = getAdminClient();
    const [
      branches,
      allRows,
      { data: overrides, error: ovErr },
      { data: submissions, error: subErr },
      { data: entries, error: entErr },
    ] = await Promise.all([
      this.listBranches(),
      getAllProductRowsCached(supabase),
      supabase
        .from("daily_sheet_rows")
        .select("sale_date, row_id, is_deleted, sort_order")
        .eq("sale_date", date),
      supabase.from("shift_submissions").select("*").eq("sale_date", date),
      supabase
        .from("sales_entries")
        .select("sale_date, branch_code, shift, row_id, val1, val2")
        .eq("sale_date", date),
    ]);
    if (ovErr) throw new AppError(ovErr.message, 500);
    if (subErr) throw new AppError(subErr.message, 500);
    if (entErr) throw new AppError(entErr.message, 500);

    const rows = filterActiveRows(
      allRows,
      (overrides ?? []) as DailySheetRow[],
      date
    );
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

    const payload: SheetPayload = {
      date,
      branches,
      rows,
      submissions: namedSubs,
      entries: ((entries ?? []) as SalesEntry[]).filter(
        (e) => e.val1 !== null || e.val2 !== null
      ),
      availableDates,
      maxHistoryDays: null,
      googleSheetsConfigured,
    };
    setCached(
      cacheKey,
      payload,
      date < today ? CACHE_TTL.HISTORICAL_DATA_MS : CACHE_TTL.DATA_MS
    );
    return {
      ...payload,
      availableDates: payload.availableDates.slice(0, visibleDaysCount),
      maxHistoryDays,
    };
  },

  async getRetentionPreview(
    retentionDays: number
  ): Promise<RetentionCleanupPreview> {
    if (
      !Number.isInteger(retentionDays) ||
      retentionDays < MIN_RETENTION_DAYS
    ) {
      throw new AppError(
        "ระยะเวลาเก็บข้อมูลต้องไม่น้อยกว่า 365 วัน (1 ปี)",
        400
      );
    }

    const cutoffDate = addDays(getBangkokToday(), -retentionDays);
    const supabase = getAdminClient();

    const [
      salesTotalRes,
      salesOldRes,
      subTotalRes,
      subOldRes,
      sheetTotalRes,
      sheetOldRes,
      prodTotalRes,
      prodCandidatesRes,
      oldestSaleRes,
    ] = await Promise.all([
      supabase.from("sales_entries").select("id", { count: "exact", head: true }),
      supabase
        .from("sales_entries")
        .select("id", { count: "exact", head: true })
        .lt("sale_date", cutoffDate),
      supabase
        .from("shift_submissions")
        .select("id", { count: "exact", head: true }),
      supabase
        .from("shift_submissions")
        .select("id", { count: "exact", head: true })
        .lt("sale_date", cutoffDate),
      supabase
        .from("daily_sheet_rows")
        .select("row_id", { count: "exact", head: true }),
      supabase
        .from("daily_sheet_rows")
        .select("row_id", { count: "exact", head: true })
        .lt("sale_date", cutoffDate),
      supabase.from("product_rows").select("id", { count: "exact", head: true }),
      supabase
        .from("product_rows")
        .select("id")
        .eq("is_fixed", false)
        .not("stopped_after_date", "is", null)
        .lt("stopped_after_date", cutoffDate),
      supabase
        .from("sales_entries")
        .select("sale_date")
        .order("sale_date", { ascending: true })
        .limit(1),
    ]);

    for (const err of [
      salesTotalRes.error,
      salesOldRes.error,
      subTotalRes.error,
      subOldRes.error,
      sheetTotalRes.error,
      sheetOldRes.error,
      prodTotalRes.error,
      prodCandidatesRes.error,
      oldestSaleRes.error,
    ]) {
      if (err) throw new AppError(err.message, 500);
    }

    const candidateIds = (prodCandidatesRes.data ?? [])
      .map((r) => String(r.id))
      .filter((id) => !FIXED_ROW_IDS.has(id));

    let stoppedProductRowsToDelete = 0;
    if (candidateIds.length > 0) {
      const { data: activeRefs, error: refErr } = await supabase
        .from("sales_entries")
        .select("row_id")
        .in("row_id", candidateIds)
        .gte("sale_date", cutoffDate);
      if (refErr) throw new AppError(refErr.message, 500);
      const protectedIds = new Set(
        (activeRefs ?? []).map((r) => String(r.row_id))
      );
      stoppedProductRowsToDelete = candidateIds.filter(
        (id) => !protectedIds.has(id)
      ).length;
    }

    const countsToDelete = {
      salesEntries: salesOldRes.count ?? 0,
      shiftSubmissions: subOldRes.count ?? 0,
      dailySheetRows: sheetOldRes.count ?? 0,
      stoppedProductRows: stoppedProductRowsToDelete,
      total: 0,
    };
    countsToDelete.total =
      countsToDelete.salesEntries +
      countsToDelete.shiftSubmissions +
      countsToDelete.dailySheetRows +
      countsToDelete.stoppedProductRows;

    const currentCounts = {
      salesEntries: salesTotalRes.count ?? 0,
      shiftSubmissions: subTotalRes.count ?? 0,
      dailySheetRows: sheetTotalRes.count ?? 0,
      productRows: prodTotalRes.count ?? 0,
    };

    const oldestSaleDate =
      oldestSaleRes.data && oldestSaleRes.data.length > 0
        ? String(oldestSaleRes.data[0].sale_date)
        : null;

    return {
      retentionDays,
      cutoffDate,
      countsToDelete,
      currentTotals: {
        ...currentCounts,
        estimatedStorageKb: estimateStorageKb(currentCounts),
      },
      oldestSaleDate,
      autoCleanupSchedule: AUTO_RETENTION_SCHEDULE_LABEL,
    };
  },

  async cleanupOldSalesData(
    retentionDays: number
  ): Promise<RetentionCleanupResult> {
    if (
      !Number.isInteger(retentionDays) ||
      retentionDays < MIN_RETENTION_DAYS
    ) {
      throw new AppError(
        "ระยะเวลาเก็บข้อมูลต้องไม่น้อยกว่า 365 วัน (1 ปี)",
        400
      );
    }

    const cutoffDate = addDays(getBangkokToday(), -retentionDays);
    const supabase = getAdminClient();

    // 1. Delete old sales_entries
    const { count: deletedSales, error: salesErr } = await supabase
      .from("sales_entries")
      .delete({ count: "exact" })
      .lt("sale_date", cutoffDate);
    if (salesErr) throw new AppError(salesErr.message, 500);

    // 2. Delete old shift_submissions
    const { count: deletedSubs, error: subErr } = await supabase
      .from("shift_submissions")
      .delete({ count: "exact" })
      .lt("sale_date", cutoffDate);
    if (subErr) throw new AppError(subErr.message, 500);

    // 3. Delete old daily_sheet_rows
    const { count: deletedSheetRows, error: sheetErr } = await supabase
      .from("daily_sheet_rows")
      .delete({ count: "exact" })
      .lt("sale_date", cutoffDate);
    if (sheetErr) throw new AppError(sheetErr.message, 500);

    // 4. Delete stopped non-fixed product_rows older than cutoff with zero remaining references
    const { data: candidates, error: candErr } = await supabase
      .from("product_rows")
      .select("id")
      .eq("is_fixed", false)
      .not("stopped_after_date", "is", null)
      .lt("stopped_after_date", cutoffDate);
    if (candErr) throw new AppError(candErr.message, 500);

    const candidateIds = (candidates ?? [])
      .map((r) => String(r.id))
      .filter((id) => !FIXED_ROW_IDS.has(id));

    let deletedProductRows = 0;
    if (candidateIds.length > 0) {
      const { data: remainingRefs, error: refErr } = await supabase
        .from("sales_entries")
        .select("row_id")
        .in("row_id", candidateIds);
      if (refErr) throw new AppError(refErr.message, 500);
      const stillReferenced = new Set(
        (remainingRefs ?? []).map((r) => String(r.row_id))
      );
      const deletableIds = candidateIds.filter(
        (id) => !stillReferenced.has(id)
      );
      if (deletableIds.length > 0) {
        const { count: delProdCount, error: delProdErr } = await supabase
          .from("product_rows")
          .delete({ count: "exact" })
          .in("id", deletableIds);
        if (delProdErr) throw new AppError(delProdErr.message, 500);
        deletedProductRows = delProdCount ?? 0;
      }
    }

    invalidateSalesDataCaches();
    invalidateRowCaches();

    const deleted = {
      salesEntries: deletedSales ?? 0,
      shiftSubmissions: deletedSubs ?? 0,
      dailySheetRows: deletedSheetRows ?? 0,
      stoppedProductRows: deletedProductRows,
      total: 0,
    };
    deleted.total =
      deleted.salesEntries +
      deleted.shiftSubmissions +
      deleted.dailySheetRows +
      deleted.stoppedProductRows;

    return {
      retentionDays,
      cutoffDate,
      deleted,
      executedAt: new Date().toISOString(),
    };
  },
};
