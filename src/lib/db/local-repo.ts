import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { createDemoResetToken, verifyDemoResetToken } from "../auth";
import {
  invalidateBranchCaches,
  invalidateRowCaches,
  invalidateSalesDataCaches,
  invalidateUserCaches,
} from "../cache";
import {
  AUTO_RETENTION_SCHEDULE_LABEL,
  DEFAULT_BRANCHES,
  FIXED_ROW_IDS,
  FIXED_ROWS,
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

interface StoredUser extends UserProfile {
  password_hash: string;
}

interface LocalDatabase {
  version: number;
  branches: Branch[];
  users: StoredUser[];
  product_rows: ProductRow[];
  daily_sheet_rows: DailySheetRow[];
  shift_submissions: ShiftSubmission[];
  sales_entries: SalesEntry[];
}

const DATA_DIR = path.join(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "dailysale-db.json");

function deterministicRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function stripPassword(user: StoredUser): UserProfile {
  const { password_hash: _ignored, ...rest } = user;
  void _ignored;
  return rest;
}

function buildSeedDatabase(): LocalDatabase {
  const now = new Date().toISOString();
  const today = getBangkokToday();
  const passwordHash = bcrypt.hashSync("password123", 10);

  const branches: Branch[] = DEFAULT_BRANCHES.map((b) => ({
    ...b,
    is_active: true,
    created_at: now,
  }));

  const users: StoredUser[] = [
    {
      id: "user_admin_1",
      full_name: "ผู้ดูแลระบบ",
      email: "admin@gmail.com",
      position: "Admin",
      role: "admin",
      branch_code: "5400",
      is_banned: false,
      password_hash: passwordHash,
      created_at: now,
      updated_at: now,
    },
    {
      id: "user_fc_1",
      full_name: "สมชาย ใจดี",
      email: "fc.somchai@gmail.com",
      position: "FC",
      role: "fc",
      branch_code: "5400",
      is_banned: false,
      password_hash: passwordHash,
      created_at: now,
      updated_at: now,
    },
    {
      id: "user_mgr_5400",
      full_name: "สุนิสา รักงาน",
      email: "mgr.5400@gmail.com",
      position: "ผู้จัดการร้าน",
      role: "mg",
      branch_code: "5400",
      is_banned: false,
      password_hash: passwordHash,
      created_at: now,
      updated_at: now,
    },
    {
      id: "user_staff_14613",
      full_name: "กิตติ พงษ์ทอง",
      email: "staff.14613@gmail.com",
      position: "พนักงานธรรมดา",
      role: "user",
      branch_code: "14613",
      is_banned: false,
      password_hash: passwordHash,
      created_at: now,
      updated_at: now,
    },
  ];

  const seedStartDate = addDays(today, -30);
  const product_rows: ProductRow[] = [
    ...FIXED_ROWS.map((r) => ({
      ...r,
      created_for_date: seedStartDate,
      stopped_after_date: null,
      created_by: "user_admin_1",
      created_at: now,
    })),
    {
      id: "custom_promo_drink",
      name: "ชุดน้ำชงโปรโมชั่น",
      is_fixed: false,
      value_count: 1,
      unit1: "ชุด",
      unit2: null,
      sort_order: 101,
      carry_over: true,
      created_for_date: addDays(today, -14),
      stopped_after_date: null,
      created_by: "user_mgr_5400",
      created_at: now,
    },
    {
      id: "custom_snack_box",
      name: "Snack Box ประชุม",
      is_fixed: false,
      value_count: 1,
      unit1: "ชุด",
      unit2: null,
      sort_order: 102,
      carry_over: true,
      created_for_date: addDays(today, -7),
      stopped_after_date: null,
      created_by: "user_fc_1",
      created_at: now,
    },
  ];

  const daily_sheet_rows: DailySheetRow[] = [];
  const shift_submissions: ShiftSubmission[] = [];
  const sales_entries: SalesEntry[] = [];

  const branchFactors: Record<string, number> = {
    "5400": 1.25,
    "14613": 1.0,
    "16344": 0.92,
    "19051": 1.1,
    "19266": 0.88,
    "19998": 1.18,
    "24209": 1.05,
  };

  const rand = deterministicRandom(20261230);

  // Seed 29 past days completely (today - 29 to today - 1)
  for (let offset = -29; offset <= -1; offset++) {
    const d = addDays(today, offset);
    const activeRows = product_rows.filter(
      (r) => r.is_fixed || (r.created_for_date && r.created_for_date <= d)
    );

    for (const branch of branches) {
      const f = branchFactors[branch.branch_code] ?? 1.0;
      const shiftRowsMap: Record<EditableShiftType, Record<string, { val1: number | null; val2: number | null }>> = {
        morning: {},
        afternoon: {},
        night: {},
      };

      for (const shift of ["morning", "afternoon", "night"] as EditableShiftType[]) {
        const shiftMult = shift === "morning" ? 1.15 : shift === "afternoon" ? 1.05 : 0.72;
        const baseSales = Math.round((14000 + rand() * 8000) * f * shiftMult);
        const customers = Math.round((110 + rand() * 65) * f * shiftMult);
        const card = Math.round(baseSales * (0.28 + rand() * 0.14));
        const perHead = Math.round(baseSales / Math.max(customers, 1));

        const values: Record<string, { val1: number | null; val2: number | null }> = {
          fixed_sales: { val1: baseSales, val2: null },
          fixed_card: { val1: card, val2: null },
          fixed_customers: { val1: customers, val2: null },
          fixed_per_head: { val1: perHead, val2: null },
          fixed_cost_writeoff: {
            val1: Math.round((450 + rand() * 450) * f * shiftMult),
            val2: Math.round((650 + rand() * 550) * f * shiftMult),
          },
          fixed_scheduled_delivery: {
            val1: Math.round((2 + rand() * 3) * shiftMult),
            val2: Math.round((1200 + rand() * 1400) * f * shiftMult),
          },
          fixed_delivery: {
            val1: Math.round((12 + rand() * 18) * f * shiftMult),
            val2: Math.round((2400 + rand() * 2600) * f * shiftMult),
          },
          fixed_all_select: {
            val1: Math.round((18 + rand() * 20) * f * shiftMult),
            val2: Math.round((720 + rand() * 850) * f * shiftMult),
          },
          fixed_all_cafe: {
            val1: Math.round((35 + rand() * 35) * f * shiftMult),
            val2: Math.round((1550 + rand() * 1650) * f * shiftMult),
          },
          fixed_food_place: {
            val1: Math.round((20 + rand() * 24) * f * shiftMult),
            val2: Math.round((1100 + rand() * 1400) * f * shiftMult),
          },
          fixed_fresh_bakery: {
            val1: Math.round((25 + rand() * 30) * f * shiftMult),
            val2: Math.round((650 + rand() * 850) * f * shiftMult),
          },
          custom_promo_drink: {
            val1: Math.round((6 + rand() * 12) * f * shiftMult),
            val2: null,
          },
          custom_snack_box: {
            val1: Math.round((2 + rand() * 6) * f * shiftMult),
            val2: null,
          },
        };

        shiftRowsMap[shift] = values;
        shift_submissions.push({
          id: crypto.randomUUID(),
          sale_date: d,
          branch_code: branch.branch_code,
          shift,
          submitted_by: branch.branch_code === "14613" ? "user_staff_14613" : "user_mgr_5400",
          submitted_at: `${d}T${shift === "morning" ? "14:05:00" : shift === "afternoon" ? "21:10:00" : "23:55:00"}+07:00`,
          updated_by: null,
          updated_at: `${d}T${shift === "morning" ? "14:05:00" : shift === "afternoon" ? "21:10:00" : "23:55:00"}+07:00`,
        });

        for (const row of activeRows) {
          const pair = values[row.id] ?? { val1: null, val2: null };
          sales_entries.push({
            sale_date: d,
            branch_code: branch.branch_code,
            shift,
            row_id: row.id,
            val1: pair.val1,
            val2: pair.val2,
            updated_at: now,
          });
        }
      }

      // Auto total submission for past days
      shift_submissions.push({
        id: crypto.randomUUID(),
        sale_date: d,
        branch_code: branch.branch_code,
        shift: "total",
        submitted_by: branch.branch_code === "14613" ? "user_staff_14613" : "user_mgr_5400",
        submitted_at: `${d}T23:55:00+07:00`,
        updated_by: null,
        updated_at: `${d}T23:55:00+07:00`,
      });
      for (const row of activeRows) {
        const v1 = sumNullable([
          shiftRowsMap.morning[row.id]?.val1,
          shiftRowsMap.afternoon[row.id]?.val1,
          shiftRowsMap.night[row.id]?.val1,
        ]);
        const v2 =
          row.value_count === 2
            ? sumNullable([
                shiftRowsMap.morning[row.id]?.val2,
                shiftRowsMap.afternoon[row.id]?.val2,
                shiftRowsMap.night[row.id]?.val2,
              ])
            : null;
        sales_entries.push({
          sale_date: d,
          branch_code: branch.branch_code,
          shift: "total",
          row_id: row.id,
          val1: v1,
          val2: v2,
          updated_at: now,
        });
      }
    }
  }

  // Seed partial data for TODAY so users can try submitting right away!
  // 5400 has morning saved (afternoon & night open to test auto-sum!)
  // 14613 has morning + afternoon saved (night open!)
  // 16344..24209 have all 3 shifts + total saved so today's charts already look rich
  const todayPlan: Record<string, EditableShiftType[]> = {
    "5400": ["morning"],
    "14613": ["morning", "afternoon"],
    "16344": ["morning", "afternoon", "night"],
    "19051": ["morning", "afternoon", "night"],
    "19266": ["morning", "afternoon", "night"],
    "19998": ["morning", "afternoon", "night"],
    "24209": ["morning", "afternoon", "night"],
  };

  for (const branch of branches) {
    const f = branchFactors[branch.branch_code] ?? 1.0;
    const shiftsToSeed = todayPlan[branch.branch_code] ?? [];
    const shiftRowsMap: Partial<
      Record<EditableShiftType, Record<string, { val1: number | null; val2: number | null }>>
    > = {};

    for (const shift of shiftsToSeed) {
      const shiftMult = shift === "morning" ? 1.15 : shift === "afternoon" ? 1.05 : 0.72;
      const baseSales = Math.round((15000 + rand() * 7500) * f * shiftMult);
      const customers = Math.round((115 + rand() * 60) * f * shiftMult);
      const values: Record<string, { val1: number | null; val2: number | null }> = {
        fixed_sales: { val1: baseSales, val2: null },
        fixed_card: { val1: Math.round(baseSales * 0.34), val2: null },
        fixed_customers: { val1: customers, val2: null },
        fixed_per_head: { val1: Math.round(baseSales / Math.max(customers, 1)), val2: null },
        fixed_cost_writeoff: {
          val1: Math.round(520 * f * shiftMult),
          val2: Math.round(780 * f * shiftMult),
        },
        fixed_scheduled_delivery: {
          val1: shift === "night" ? 1 : 3,
          val2: Math.round(1450 * f * shiftMult),
        },
        fixed_delivery: {
          val1: Math.round(16 * f * shiftMult),
          val2: Math.round(2850 * f * shiftMult),
        },
        fixed_all_select: {
          val1: Math.round(24 * f * shiftMult),
          val2: Math.round(980 * f * shiftMult),
        },
        fixed_all_cafe: {
          val1: Math.round(48 * f * shiftMult),
          val2: Math.round(2150 * f * shiftMult),
        },
        fixed_food_place: {
          val1: Math.round(28 * f * shiftMult),
          val2: Math.round(1680 * f * shiftMult),
        },
        fixed_fresh_bakery: {
          val1: Math.round(32 * f * shiftMult),
          val2: Math.round(890 * f * shiftMult),
        },
        custom_promo_drink: {
          val1: Math.round(10 * f * shiftMult),
          val2: null,
        },
        custom_snack_box: {
          val1: shift === "afternoon" ? 0 : Math.round(4 * f * shiftMult),
          val2: null,
        },
      };
      shiftRowsMap[shift] = values;
      shift_submissions.push({
        id: crypto.randomUUID(),
        sale_date: today,
        branch_code: branch.branch_code,
        shift,
        submitted_by: branch.branch_code === "14613" ? "user_staff_14613" : "user_mgr_5400",
        submitted_at: now,
        updated_by: null,
        updated_at: now,
      });
      for (const row of product_rows) {
        const pair = values[row.id] ?? { val1: null, val2: null };
        sales_entries.push({
          sale_date: today,
          branch_code: branch.branch_code,
          shift,
          row_id: row.id,
          val1: pair.val1,
          val2: pair.val2,
          updated_at: now,
        });
      }
    }

    if (shiftsToSeed.includes("night")) {
      shift_submissions.push({
        id: crypto.randomUUID(),
        sale_date: today,
        branch_code: branch.branch_code,
        shift: "total",
        submitted_by: "user_mgr_5400",
        submitted_at: now,
        updated_by: null,
        updated_at: now,
      });
      for (const row of product_rows) {
        const v1 = sumNullable([
          shiftRowsMap.morning?.[row.id]?.val1,
          shiftRowsMap.afternoon?.[row.id]?.val1,
          shiftRowsMap.night?.[row.id]?.val1,
        ]);
        const v2 =
          row.value_count === 2
            ? sumNullable([
                shiftRowsMap.morning?.[row.id]?.val2,
                shiftRowsMap.afternoon?.[row.id]?.val2,
                shiftRowsMap.night?.[row.id]?.val2,
              ])
            : null;
        sales_entries.push({
          sale_date: today,
          branch_code: branch.branch_code,
          shift: "total",
          row_id: row.id,
          val1: v1,
          val2: v2,
          updated_at: now,
        });
      }
    }
  }

  return {
    version: 2,
    branches,
    users,
    product_rows,
    daily_sheet_rows,
    shift_submissions,
    sales_entries,
  };
}

let cachedDb: LocalDatabase | null = null;
let cachedMtimeMs = 0;

function readDb(): LocalDatabase {
  if (!fs.existsSync(DB_FILE)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const seed = buildSeedDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), "utf-8");
    cachedDb = seed;
    cachedMtimeMs = fs.statSync(DB_FILE).mtimeMs;
    return seed;
  }
  const stat = fs.statSync(DB_FILE);
  if (cachedDb && stat.mtimeMs === cachedMtimeMs) {
    return cachedDb;
  }
  const raw = fs.readFileSync(DB_FILE, "utf-8");
  const parsed = JSON.parse(raw) as LocalDatabase;
  if (parsed.version !== 2) {
    const seed = buildSeedDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), "utf-8");
    cachedDb = seed;
    cachedMtimeMs = fs.statSync(DB_FILE).mtimeMs;
    return seed;
  }
  for (const u of parsed.users) {
    if (u.position === "ผู้จัดการร้าน" && u.role === "user") {
      u.role = "mg";
    }
  }
  cachedDb = parsed;
  cachedMtimeMs = stat.mtimeMs;
  return parsed;
}

function writeDb(db: LocalDatabase): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf-8");
  fs.renameSync(tmpFile, DB_FILE);
  cachedDb = db;
  cachedMtimeMs = fs.statSync(DB_FILE).mtimeMs;
}

function getActiveRowsFromDb(db: LocalDatabase, date: string): ProductRow[] {
  const overrides = new Map<string, DailySheetRow>();
  for (const ov of db.daily_sheet_rows) {
    if (ov.sale_date === date) {
      overrides.set(ov.row_id, ov);
    }
  }

  const active = db.product_rows.filter((row) => {
    if (row.is_fixed) return true;
    const ov = overrides.get(row.id);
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
    const orderA = overrides.get(a.id)?.sort_order ?? a.sort_order;
    const orderB = overrides.get(b.id)?.sort_order ?? b.sort_order;
    if (orderA !== orderB) return orderA - orderB;
    return a.created_at.localeCompare(b.created_at);
  });
}

function recalculateTotalForBranchDate(
  db: LocalDatabase,
  saleDate: string,
  branchCode: string,
  userId: string
): ShiftSubmission | null {
  const hasNight = db.shift_submissions.some(
    (s) => s.sale_date === saleDate && s.branch_code === branchCode && s.shift === "night"
  );
  if (!hasNight) return null;

  const now = new Date().toISOString();
  const activeRows = getActiveRowsFromDb(db, saleDate);

  // Build lookup of morning/afternoon/night entries
  const lookup = new Map<string, SalesEntry>();
  for (const e of db.sales_entries) {
    if (
      e.sale_date === saleDate &&
      e.branch_code === branchCode &&
      (e.shift === "morning" || e.shift === "afternoon" || e.shift === "night")
    ) {
      lookup.set(`${e.shift}:${e.row_id}`, e);
    }
  }

  // Also include any row that already has entries on this date (even if row removed later)
  const rowIds = new Set<string>(activeRows.map((r) => r.id));
  for (const e of db.sales_entries) {
    if (e.sale_date === saleDate && e.branch_code === branchCode && e.shift !== "total") {
      rowIds.add(e.row_id);
    }
  }
  const rowMeta = new Map(db.product_rows.map((r) => [r.id, r]));

  // Remove old total entries for this branch+date
  db.sales_entries = db.sales_entries.filter(
    (e) => !(e.sale_date === saleDate && e.branch_code === branchCode && e.shift === "total")
  );

  for (const rowId of rowIds) {
    const m = lookup.get(`morning:${rowId}`);
    const a = lookup.get(`afternoon:${rowId}`);
    const n = lookup.get(`night:${rowId}`);
    const meta = rowMeta.get(rowId);
    const val1 = sumNullable([m?.val1, a?.val1, n?.val1]);
    const val2 =
      meta?.value_count === 2 ? sumNullable([m?.val2, a?.val2, n?.val2]) : null;
    db.sales_entries.push({
      sale_date: saleDate,
      branch_code: branchCode,
      shift: "total",
      row_id: rowId,
      val1,
      val2,
      updated_at: now,
    });
  }

  let totalSub = db.shift_submissions.find(
    (s) => s.sale_date === saleDate && s.branch_code === branchCode && s.shift === "total"
  );
  if (totalSub) {
    totalSub.updated_by = userId;
    totalSub.updated_at = now;
  } else {
    totalSub = {
      id: crypto.randomUUID(),
      sale_date: saleDate,
      branch_code: branchCode,
      shift: "total",
      submitted_by: userId,
      submitted_at: now,
      updated_by: userId,
      updated_at: now,
    };
    db.shift_submissions.push(totalSub);
  }
  return totalSub;
}

function attachUserNames(
  db: LocalDatabase,
  submissions: ShiftSubmission[]
): ShiftSubmission[] {
  const userMap = new Map(db.users.map((u) => [u.id, u.full_name]));
  return submissions.map((s) => ({
    ...s,
    submitted_by_name: s.submitted_by ? userMap.get(s.submitted_by) ?? null : null,
    updated_by_name: s.updated_by ? userMap.get(s.updated_by) ?? null : null,
  }));
}

export const localRepo: DataRepository = {
  async findUserByEmail(email: string): Promise<UserProfile | null> {
    const db = readDb();
    const target = email.trim().toLowerCase();
    const user = db.users.find((u) => u.email.toLowerCase() === target);
    return user ? stripPassword(user) : null;
  },

  async findUserById(id: string): Promise<UserProfile | null> {
    const db = readDb();
    const user = db.users.find((u) => u.id === id);
    return user ? stripPassword(user) : null;
  },

  async verifyPassword(email: string, password: string): Promise<UserProfile | null> {
    const db = readDb();
    const target = email.trim().toLowerCase();
    const user = db.users.find((u) => u.email.toLowerCase() === target);
    if (!user) return null;
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return null;
    return stripPassword(user);
  },

  async hasAnyFC(): Promise<boolean> {
    const db = readDb();
    return db.users.some((u) => u.role === "fc" && !u.is_banned);
  },

  async listUsers(): Promise<UserProfile[]> {
    const db = readDb();
    return db.users
      .map(stripPassword)
      .sort((a, b) => {
        const rank = { admin: 0, fc: 1, mg: 2, user: 3 };
        if (rank[a.role] !== rank[b.role]) return rank[a.role] - rank[b.role];
        return a.full_name.localeCompare(b.full_name, "th");
      });
  },

  async createUser(input: CreateUserInput): Promise<UserProfile> {
    const db = readDb();
    const normalizedEmail = input.email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      throw new AppError("Gmail นี้ถูกใช้งานแล้ว", 409);
    }

    if (input.branch_code) {
      const code = input.branch_code.trim();
      if (code && !db.branches.some((b) => b.branch_code === code)) {
        db.branches.push({
          branch_code: code,
          branch_name: `สาขา ${code}`,
          is_active: true,
          created_at: new Date().toISOString(),
        });
      }
    }

    const now = new Date().toISOString();
    const passwordHash = await bcrypt.hash(input.password, 10);
    const user: StoredUser = {
      id: `user_${crypto.randomUUID()}`,
      full_name: input.full_name.trim(),
      email: normalizedEmail,
      position: input.position,
      role: input.role,
      branch_code: input.branch_code ? input.branch_code.trim() : null,
      is_banned: false,
      password_hash: passwordHash,
      created_at: now,
      updated_at: now,
    };
    db.users.push(user);
    writeDb(db);
    invalidateUserCaches(user.id);
    return stripPassword(user);
  },

  async updateUser(id: string, input: UpdateUserInput): Promise<UserProfile> {
    const db = readDb();
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx === -1) throw new AppError("ไม่พบผู้ใช้งานนี้", 404);

    const existing = db.users[idx];
    if (input.email !== undefined) {
      const normalized = input.email.trim().toLowerCase();
      if (
        db.users.some(
          (u) => u.id !== id && u.email.toLowerCase() === normalized
        )
      ) {
        throw new AppError("Gmail นี้ถูกใช้งานโดยบัญชีอื่นแล้ว", 409);
      }
      existing.email = normalized;
    }
    if (input.full_name !== undefined) existing.full_name = input.full_name.trim();
    if (input.position !== undefined) existing.position = input.position;
    if (input.role !== undefined) existing.role = input.role;
    if (input.branch_code !== undefined) {
      const code = input.branch_code ? input.branch_code.trim() : null;
      if (code && !db.branches.some((b) => b.branch_code === code)) {
        db.branches.push({
          branch_code: code,
          branch_name: `สาขา ${code}`,
          is_active: true,
          created_at: new Date().toISOString(),
        });
      }
      existing.branch_code = code;
    }
    if (input.is_banned !== undefined) existing.is_banned = input.is_banned;
    if (input.password && input.password.trim().length > 0) {
      existing.password_hash = await bcrypt.hash(input.password, 10);
    }
    existing.updated_at = new Date().toISOString();
    writeDb(db);
    invalidateUserCaches(id);
    return stripPassword(existing);
  },

  async deleteUser(id: string): Promise<void> {
    const db = readDb();
    const before = db.users.length;
    db.users = db.users.filter((u) => u.id !== id);
    if (db.users.length === before) throw new AppError("ไม่พบผู้ใช้งานนี้", 404);
    writeDb(db);
    invalidateUserCaches(id);
  },

  async requestPasswordReset(
    email: string,
    redirectTo: string
  ): Promise<{ mode: "email" | "demo"; demoResetUrl?: string }> {
    const user = await this.findUserByEmail(email);
    if (!user) {
      throw new AppError("ไม่พบบัญชี Gmail นี้ในระบบ", 404);
    }
    if (user.is_banned) {
      throw new AppError(
        "บัญชีนี้ถูกระงับการใช้งาน ไม่สามารถรีเซ็ตรหัสผ่านได้ กรุณาติดต่อ Admin",
        403
      );
    }
    const token = await createDemoResetToken(user);
    return {
      mode: "demo",
      demoResetUrl: `${redirectTo}?demo_token=${encodeURIComponent(token)}`,
    };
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
    if (!input.demo_token) {
      throw new AppError(
        "ไม่พบโทเค็นยืนยันตัวตน กรุณาเปิดลิงก์จากอีเมลใหม่อีกครั้ง",
        400
      );
    }
    const parsed = await verifyDemoResetToken(input.demo_token);
    if (!parsed) {
      throw new AppError(
        "ลิงก์รีเซ็ตรหัสผ่านหมดอายุหรือไม่ถูกต้อง กรุณาขอลิงก์ใหม่อีกครั้ง",
        400
      );
    }
    const user = await this.findUserById(parsed.userId);
    if (!user) {
      throw new AppError("ไม่พบบัญชีผู้ใช้งานนี้ในระบบ", 404);
    }
    if (user.is_banned) {
      throw new AppError(
        "บัญชีนี้ถูกระงับการใช้งาน ไม่สามารถเปลี่ยนรหัสผ่านได้ กรุณาติดต่อ Admin",
        403
      );
    }
    await this.updateUser(parsed.userId, { password: input.new_password });
    return { email: user.email };
  },

  async listBranches(): Promise<Branch[]> {
    const db = readDb();
    return [...db.branches].sort((a, b) =>
      compareBranchCodes(a.branch_code, b.branch_code)
    );
  },

  async ensureBranch(branchCode: string, branchName?: string): Promise<Branch> {
    const db = readDb();
    const code = branchCode.trim();
    const existing = db.branches.find((b) => b.branch_code === code);
    if (existing) {
      if (branchName && branchName.trim() !== "") {
        existing.branch_name = branchName.trim();
        writeDb(db);
      }
      return existing;
    }
    const branch: Branch = {
      branch_code: code,
      branch_name: branchName?.trim() || `สาขา ${code}`,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    db.branches.push(branch);
    writeDb(db);
    invalidateBranchCaches();
    return branch;
  },

  async deleteBranch(branchCode: string): Promise<void> {
    const db = readDb();
    const code = branchCode.trim();
    if (!db.branches.some((b) => b.branch_code === code)) {
      throw new AppError("ไม่พบสาขานี้", 404);
    }
    const hasData = db.shift_submissions.some((s) => s.branch_code === code);
    if (hasData) {
      throw new AppError(
        "ไม่สามารถลบสาขาที่มีข้อมูลยอดขายบันทึกไว้แล้วได้",
        409
      );
    }
    const hasUsers = db.users.some((u) => u.branch_code === code);
    if (hasUsers) {
      throw new AppError("ไม่สามารถลบสาขาที่มีผู้ใช้งานผูกอยู่ได้", 409);
    }
    db.branches = db.branches.filter((b) => b.branch_code !== code);
    writeDb(db);
    invalidateBranchCaches();
  },

  async getActiveRowsForDate(date: string): Promise<ProductRow[]> {
    const db = readDb();
    return getActiveRowsFromDb(db, date);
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
    const db = readDb();
    const trimmedName = input.name.trim();
    if (!trimmedName) throw new AppError("กรุณากรอกชื่อสินค้า", 400);

    const maxOrder = db.product_rows.reduce(
      (max, r) => Math.max(max, r.sort_order),
      100
    );
    const now = new Date().toISOString();
    const row: ProductRow = {
      id: `custom_${crypto.randomUUID().slice(0, 8)}`,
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
      created_at: now,
    };
    db.product_rows.push(row);
    db.daily_sheet_rows.push({
      sale_date: input.sale_date,
      row_id: row.id,
      is_deleted: false,
      sort_order: row.sort_order,
    });
    writeDb(db);
    invalidateRowCaches();
    return row;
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
    const db = readDb();
    const row = db.product_rows.find((r) => r.id === rowId);
    if (!row) throw new AppError("ไม่พบแถวสินค้านี้", 404);
    if (row.is_fixed) {
      throw new AppError("ไม่สามารถแก้ไขแถวสินค้ามาตรฐานได้", 400);
    }

    if (input.name !== undefined) {
      const trimmed = input.name.trim();
      if (!trimmed) throw new AppError("กรุณากรอกชื่อสินค้า", 400);
      row.name = trimmed;
    }
    if (input.value_count !== undefined) row.value_count = input.value_count;
    if (input.unit1 !== undefined) row.unit1 = input.unit1;
    if (input.unit2 !== undefined) row.unit2 = input.unit2;
    if (input.carry_over !== undefined) row.carry_over = input.carry_over;

    writeDb(db);
    invalidateRowCaches();
    return row;
  },

  async deleteCustomRowForDate(rowId: string, saleDate: string): Promise<void> {
    const db = readDb();
    if (FIXED_ROW_IDS.has(rowId)) {
      throw new AppError("ไม่สามารถลบแถวสินค้ามาตรฐานได้", 400);
    }
    const row = db.product_rows.find((r) => r.id === rowId);
    if (!row) throw new AppError("ไม่พบแถวสินค้านี้", 404);
    if (row.is_fixed) {
      throw new AppError("ไม่สามารถลบแถวสินค้ามาตรฐานได้", 400);
    }

    // Mark deleted ONLY for saleDate so previous days stay untouched
    const existingOv = db.daily_sheet_rows.find(
      (ov) => ov.sale_date === saleDate && ov.row_id === rowId
    );
    if (existingOv) {
      existingOv.is_deleted = true;
    } else {
      db.daily_sheet_rows.push({
        sale_date: saleDate,
        row_id: rowId,
        is_deleted: true,
        sort_order: row.sort_order,
      });
    }

    // Stop carrying forward to dates >= saleDate (keep dates < saleDate intact!)
    if (row.carry_over) {
      if (!row.stopped_after_date || saleDate < row.stopped_after_date) {
        row.stopped_after_date = saleDate;
      }
    }

    writeDb(db);
    invalidateRowCaches();
  },

  async getDailySales(
    date: string,
    viewer: UserProfile,
    branchFilter?: string | null
  ): Promise<DailySalesPayload> {
    const db = readDb();
    const rows = getActiveRowsFromDb(db, date);
    const allBranches = [...db.branches].sort((a, b) =>
      compareBranchCodes(a.branch_code, b.branch_code)
    );

    let visibleBranches = allBranches;
    if (viewer.role === "user") {
      visibleBranches = allBranches.filter(
        (b) => b.branch_code === viewer.branch_code
      );
    } else if (branchFilter && branchFilter !== "all") {
      visibleBranches = allBranches.filter((b) => b.branch_code === branchFilter);
    }

    const allowedCodes = new Set(visibleBranches.map((b) => b.branch_code));
    const submissions = attachUserNames(
      db,
      db.shift_submissions.filter(
        (s) => s.sale_date === date && allowedCodes.has(s.branch_code)
      )
    );
    const entries = db.sales_entries
      .filter(
        (e) =>
          e.sale_date === date &&
          allowedCodes.has(e.branch_code) &&
          (e.val1 !== null || e.val2 !== null)
      )
      .map(({ sale_date, branch_code, shift, row_id, val1, val2 }) => ({
        sale_date,
        branch_code,
        shift,
        row_id,
        val1,
        val2,
      }));

    return {
      date,
      rows,
      branches: visibleBranches,
      submissions,
      entries,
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
    const db = readDb();
    const branchCode = input.branch_code.trim();
    if (!branchCode) throw new AppError("กรุณาระบุเลขสาขา", 400);

    if (
      db.shift_submissions.some(
        (s) =>
          s.sale_date === input.sale_date &&
          s.branch_code === branchCode &&
          s.shift === input.shift
      )
    ) {
      throw new AppError(
        "ผลัดนี้ถูกบันทึกแล้ว ไม่สามารถบันทึกซ้ำได้ (กรุณาใช้ปุ่มแก้ไขข้อมูล)",
        409
      );
    }

    if (!db.branches.some((b) => b.branch_code === branchCode)) {
      db.branches.push({
        branch_code: branchCode,
        branch_name: `สาขา ${branchCode}`,
        is_active: true,
        created_at: new Date().toISOString(),
      });
    }

    const now = new Date().toISOString();
    const rowMeta = new Map(db.product_rows.map((r) => [r.id, r]));

    for (const entry of input.entries) {
      const meta = rowMeta.get(entry.row_id);
      if (!meta) continue;
      const val1 = parseNullableNumber(entry.val1);
      const val2 = meta.value_count === 2 ? parseNullableNumber(entry.val2) : null;
      db.sales_entries = db.sales_entries.filter(
        (e) =>
          !(
            e.sale_date === input.sale_date &&
            e.branch_code === branchCode &&
            e.shift === input.shift &&
            e.row_id === entry.row_id
          )
      );
      db.sales_entries.push({
        sale_date: input.sale_date,
        branch_code: branchCode,
        shift: input.shift,
        row_id: entry.row_id,
        val1,
        val2,
        updated_at: now,
      });
    }

    const submission: ShiftSubmission = {
      id: crypto.randomUUID(),
      sale_date: input.sale_date,
      branch_code: branchCode,
      shift: input.shift,
      submitted_by: input.user.id,
      submitted_at: now,
      updated_by: null,
      updated_at: now,
    };
    db.shift_submissions.push(submission);

    let totalSubmission: ShiftSubmission | null = null;
    if (input.shift === "night") {
      totalSubmission = recalculateTotalForBranchDate(
        db,
        input.sale_date,
        branchCode,
        input.user.id
      );
    }

    writeDb(db);
    invalidateSalesDataCaches(input.sale_date);
    return {
      submission: attachUserNames(db, [submission])[0],
      totalSubmission: totalSubmission
        ? attachUserNames(db, [totalSubmission])[0]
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
    const db = readDb();
    const branchCode = input.branch_code.trim();
    const submission = db.shift_submissions.find(
      (s) =>
        s.sale_date === input.sale_date &&
        s.branch_code === branchCode &&
        s.shift === input.shift
    );
    if (!submission) {
      throw new AppError("ผลัดนี้ยังไม่ได้บันทึก กรุณากดบันทึกใหม่ก่อนแก้ไข", 404);
    }

    const now = new Date().toISOString();
    const rowMeta = new Map(db.product_rows.map((r) => [r.id, r]));

    for (const entry of input.entries) {
      const meta = rowMeta.get(entry.row_id);
      if (!meta) continue;
      const val1 = parseNullableNumber(entry.val1);
      const val2 = meta.value_count === 2 ? parseNullableNumber(entry.val2) : null;
      db.sales_entries = db.sales_entries.filter(
        (e) =>
          !(
            e.sale_date === input.sale_date &&
            e.branch_code === branchCode &&
            e.shift === input.shift &&
            e.row_id === entry.row_id
          )
      );
      db.sales_entries.push({
        sale_date: input.sale_date,
        branch_code: branchCode,
        shift: input.shift,
        row_id: entry.row_id,
        val1,
        val2,
        updated_at: now,
      });
    }

    submission.updated_by = input.user.id;
    submission.updated_at = now;

    // Recalculate total if night shift is already submitted
    const totalSubmission = recalculateTotalForBranchDate(
      db,
      input.sale_date,
      branchCode,
      input.user.id
    );

    writeDb(db);
    invalidateSalesDataCaches(input.sale_date);
    return {
      submission: attachUserNames(db, [submission])[0],
      totalSubmission: totalSubmission
        ? attachUserNames(db, [totalSubmission])[0]
        : null,
    };
  },

  async getChartsData(query: ChartsQuery): Promise<ChartsPayload> {
    const db = readDb();
    const today = getBangkokToday();
    const maxHistoryDays = maxHistoryDaysForRole(query.viewer.role);

    let effectiveDays = Math.max(1, Math.min(query.days, 90));
    if (maxHistoryDays !== null && effectiveDays > maxHistoryDays) {
      effectiveDays = maxHistoryDays;
    }

    let safeEndDate = query.date;
    if (safeEndDate > today) safeEndDate = today;
    if (maxHistoryDays !== null) {
      const minAllowedDate = addDays(today, -(maxHistoryDays - 1));
      if (safeEndDate < minAllowedDate) {
        safeEndDate = minAllowedDate;
      }
    }

    let startDate = addDays(safeEndDate, -(effectiveDays - 1));
    if (maxHistoryDays !== null) {
      const minAllowedDate = addDays(today, -(maxHistoryDays - 1));
      if (startDate < minAllowedDate) {
        startDate = minAllowedDate;
      }
    }
    effectiveDays = Math.max(1, daysBetween(startDate, safeEndDate) + 1);

    const allBranches = [...db.branches].sort((a, b) =>
      compareBranchCodes(a.branch_code, b.branch_code)
    );
    const branchCodes = new Set(allBranches.map((b) => b.branch_code));

    const availableRows = getActiveRowsFromDb(db, safeEndDate);
    const selectedRow =
      availableRows.find((r) => r.id === query.rowId) ??
      db.product_rows.find((r) => r.id === "fixed_sales") ??
      availableRows[0];
    const shiftMetricRow =
      availableRows.find((r) => r.id === query.shiftMetricRowId) ??
      db.product_rows.find((r) => r.id === "fixed_sales") ??
      availableRows[0];

    const selectedShift: ShiftType = query.shift;

    // Fast entry index for window
    const entriesInWindow = db.sales_entries.filter(
      (e) =>
        e.sale_date >= startDate &&
        e.sale_date <= safeEndDate &&
        branchCodes.has(e.branch_code)
    );

    const submissionSet = new Set(
      db.shift_submissions
        .filter((s) => s.sale_date >= startDate && s.sale_date <= safeEndDate)
        .map((s) => `${s.sale_date}:${s.branch_code}:${s.shift}`)
    );

    const entryMap = new Map<string, SalesEntry>();
    for (const e of entriesInWindow) {
      entryMap.set(`${e.sale_date}:${e.branch_code}:${e.shift}:${e.row_id}`, e);
    }

    // 1. Shift comparison across all branches for safeEndDate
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
      const totalVal1 =
        t?.val1 ?? sumNullable([m?.val1, a?.val1, n?.val1]);
      const totalVal2 =
        shiftMetricRow.value_count === 2
          ? t?.val2 ?? sumNullable([m?.val2, a?.val2, n?.val2])
          : null;

      return {
        branch_code: branch.branch_code,
        branch_name: branch.branch_name,
        morning: submissionSet.has(`${safeEndDate}:${branch.branch_code}:morning`)
          ? m?.val1 ?? null
          : null,
        afternoon: submissionSet.has(`${safeEndDate}:${branch.branch_code}:afternoon`)
          ? a?.val1 ?? null
          : null,
        night: submissionSet.has(`${safeEndDate}:${branch.branch_code}:night`)
          ? n?.val1 ?? null
          : null,
        total: totalVal1,
        morning_val2: m?.val2 ?? null,
        afternoon_val2: a?.val2 ?? null,
        night_val2: n?.val2 ?? null,
        total_val2: totalVal2,
      };
    });

    // 2a. Daily total bar snapshot for selected date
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

    // 2b. Daily trend across [startDate..safeEndDate]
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

    // 3. Product comparison across branches for safeEndDate + selectedShift
    const productComparison: ProductComparisonPoint[] = allBranches.map(
      (branch) => {
        if (selectedShift === "total") {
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
          `${safeEndDate}:${branch.branch_code}:${selectedShift}:${selectedRow.id}`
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
      selectedShift,
      availableRows,
      branches: allBranches,
      shiftComparison,
      dailyTotalsForDate,
      dailyTrend,
      productComparison,
      dateEntries: entriesInWindow
        .filter(
          (e) =>
            e.sale_date === safeEndDate &&
            (e.val1 !== null || e.val2 !== null)
        )
        .map(({ sale_date, branch_code, shift, row_id, val1, val2 }) => ({
          sale_date,
          branch_code,
          shift,
          row_id,
          val1,
          val2,
        })),
    };
  },

  async getSheetData(date: string, viewer: UserProfile): Promise<SheetPayload> {
    const db = readDb();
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

    const branches = [...db.branches].sort((a, b) =>
      compareBranchCodes(a.branch_code, b.branch_code)
    );
    const rows = getActiveRowsFromDb(db, date);
    const submissions = attachUserNames(
      db,
      db.shift_submissions.filter((s) => s.sale_date === date)
    );
    const entries = db.sales_entries
      .filter(
        (e) => e.sale_date === date && (e.val1 !== null || e.val2 !== null)
      )
      .map(({ sale_date, branch_code, shift, row_id, val1, val2 }) => ({
        sale_date,
        branch_code,
        shift,
        row_id,
        val1,
        val2,
      }));

    const visibleDaysCount = maxHistoryDays ?? 30;
    const availableDates: string[] = [];
    for (let i = 0; i < visibleDaysCount; i++) {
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
      submissions,
      entries,
      availableDates,
      maxHistoryDays,
      googleSheetsConfigured,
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

    const db = readDb();
    const cutoffDate = addDays(getBangkokToday(), -retentionDays);

    const oldSalesCount = db.sales_entries.filter(
      (e) => e.sale_date < cutoffDate
    ).length;
    const oldSubCount = db.shift_submissions.filter(
      (s) => s.sale_date < cutoffDate
    ).length;
    const oldSheetRowCount = db.daily_sheet_rows.filter(
      (r) => r.sale_date < cutoffDate
    ).length;

    const keptReferencedIds = new Set(
      db.sales_entries
        .filter((e) => e.sale_date >= cutoffDate)
        .map((e) => e.row_id)
    );
    const oldStoppedProductCount = db.product_rows.filter(
      (r) =>
        !r.is_fixed &&
        !FIXED_ROW_IDS.has(r.id) &&
        r.stopped_after_date !== null &&
        r.stopped_after_date < cutoffDate &&
        !keptReferencedIds.has(r.id)
    ).length;

    const oldestSaleDate = db.sales_entries.reduce<string | null>(
      (oldest, entry) => {
        if (!oldest || entry.sale_date < oldest) return entry.sale_date;
        return oldest;
      },
      null
    );

    const currentCounts = {
      salesEntries: db.sales_entries.length,
      shiftSubmissions: db.shift_submissions.length,
      dailySheetRows: db.daily_sheet_rows.length,
      productRows: db.product_rows.length,
    };

    return {
      retentionDays,
      cutoffDate,
      countsToDelete: {
        salesEntries: oldSalesCount,
        shiftSubmissions: oldSubCount,
        dailySheetRows: oldSheetRowCount,
        stoppedProductRows: oldStoppedProductCount,
        total:
          oldSalesCount + oldSubCount + oldSheetRowCount + oldStoppedProductCount,
      },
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

    const db = readDb();
    const cutoffDate = addDays(getBangkokToday(), -retentionDays);

    const prevSalesLen = db.sales_entries.length;
    db.sales_entries = db.sales_entries.filter(
      (e) => e.sale_date >= cutoffDate
    );
    const deletedSales = prevSalesLen - db.sales_entries.length;

    const prevSubLen = db.shift_submissions.length;
    db.shift_submissions = db.shift_submissions.filter(
      (s) => s.sale_date >= cutoffDate
    );
    const deletedSubs = prevSubLen - db.shift_submissions.length;

    const prevSheetLen = db.daily_sheet_rows.length;
    db.daily_sheet_rows = db.daily_sheet_rows.filter(
      (r) => r.sale_date >= cutoffDate
    );
    const deletedSheetRows = prevSheetLen - db.daily_sheet_rows.length;

    const stillReferenced = new Set(db.sales_entries.map((e) => e.row_id));
    const prevProdLen = db.product_rows.length;
    db.product_rows = db.product_rows.filter(
      (r) =>
        r.is_fixed ||
        FIXED_ROW_IDS.has(r.id) ||
        r.stopped_after_date === null ||
        r.stopped_after_date >= cutoffDate ||
        stillReferenced.has(r.id)
    );
    const deletedProductRows = prevProdLen - db.product_rows.length;

    writeDb(db);
    invalidateSalesDataCaches();
    invalidateRowCaches();

    return {
      retentionDays,
      cutoffDate,
      deleted: {
        salesEntries: deletedSales,
        shiftSubmissions: deletedSubs,
        dailySheetRows: deletedSheetRows,
        stoppedProductRows: deletedProductRows,
        total:
          deletedSales + deletedSubs + deletedSheetRows + deletedProductRows,
      },
      executedAt: new Date().toISOString(),
    };
  },
};
