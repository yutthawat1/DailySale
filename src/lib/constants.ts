import type {
  EditableShiftType,
  ProductRow,
  ShiftType,
  SignupPosition,
  UserPosition,
  UserRole,
} from "./types";

export const FIXED_ROWS: Omit<
  ProductRow,
  "created_for_date" | "stopped_after_date" | "created_by" | "created_at"
>[] = [
  {
    id: "fixed_sales",
    name: "ยอดขาย",
    is_fixed: true,
    value_count: 1,
    unit1: "บาท",
    unit2: null,
    sort_order: 1,
    carry_over: true,
  },
  {
    id: "fixed_card",
    name: "บัตร",
    is_fixed: true,
    value_count: 1,
    unit1: "บาท",
    unit2: null,
    sort_order: 2,
    carry_over: true,
  },
  {
    id: "fixed_customers",
    name: "ลูกค้า",
    is_fixed: true,
    value_count: 1,
    unit1: "บาท",
    unit2: null,
    sort_order: 3,
    carry_over: true,
  },
  {
    id: "fixed_per_head",
    name: "ต่อหัว",
    is_fixed: true,
    value_count: 1,
    unit1: "บาท",
    unit2: null,
    sort_order: 4,
    carry_over: true,
  },
  {
    id: "fixed_cost_writeoff",
    name: "ตัดจ่ายทุน",
    is_fixed: true,
    value_count: 2,
    unit1: "ต้นทุน",
    unit2: "บาท",
    sort_order: 5,
    carry_over: true,
  },
  {
    id: "fixed_scheduled_delivery",
    name: "จัดส่งตามรอบ",
    is_fixed: true,
    value_count: 2,
    unit1: "รอบ",
    unit2: "บาท",
    sort_order: 6,
    carry_over: true,
  },
  {
    id: "fixed_delivery",
    name: "Delivery",
    is_fixed: true,
    value_count: 2,
    unit1: "รอบ",
    unit2: "บาท",
    sort_order: 7,
    carry_over: true,
  },
  {
    id: "fixed_all_select",
    name: "AllSelect",
    is_fixed: true,
    value_count: 2,
    unit1: "แก้ว",
    unit2: "บาท",
    sort_order: 8,
    carry_over: true,
  },
  {
    id: "fixed_all_cafe",
    name: "AllCafe",
    is_fixed: true,
    value_count: 2,
    unit1: "แก้ว",
    unit2: "บาท",
    sort_order: 9,
    carry_over: true,
  },
  {
    id: "fixed_food_place",
    name: "FoodPlace",
    is_fixed: true,
    value_count: 2,
    unit1: "เสริฟ",
    unit2: "บาท",
    sort_order: 10,
    carry_over: true,
  },
  {
    id: "fixed_fresh_bakery",
    name: "อบสด",
    is_fixed: true,
    value_count: 2,
    unit1: "ชิ้น",
    unit2: "บาท",
    sort_order: 11,
    carry_over: true,
  },
];

export const FIXED_ROW_IDS = new Set(FIXED_ROWS.map((r) => r.id));

export const SIGNUP_POSITIONS: {
  value: SignupPosition;
  label: string;
  radioNumber: number;
  description: string;
}[] = [
  {
    value: "FC",
    label: "FC",
    radioNumber: 1,
    description: "ดูทุกสาขา, กราฟ/Sheet 1 เดือน, แบนผู้ใช้ระดับ MG (สมัครเองได้ 1 คน)",
  },
  {
    value: "ผู้จัดการร้าน",
    label: "ผู้จัดการ",
    radioNumber: 2,
    description: "สิทธิ์ MG ประจำสาขา · ดูยอดขายทุกสาขา, Sheet 7 วัน, จัดการ/แบนผู้ใช้ในสาขา",
  },
  {
    value: "ผู้ช่วยผู้จัดการร้าน",
    label: "ผู้ช่วยผู้จัดการ",
    radioNumber: 3,
    description: "สิทธิผู้ใช้ปกติ ประจำสาขาของตนเอง",
  },
  {
    value: "พนักงานธรรมดา",
    label: "พนักงาน",
    radioNumber: 4,
    description: "สิทธิผู้ใช้ปกติ ประจำสาขาของตนเอง",
  },
];

export const ALL_POSITIONS: UserPosition[] = [
  "Admin",
  "FC",
  "ผู้จัดการร้าน",
  "ผู้ช่วยผู้จัดการร้าน",
  "พนักงานธรรมดา",
];

export const MG_ASSIGNABLE_POSITIONS: UserPosition[] = [
  "ผู้จัดการร้าน",
  "ผู้ช่วยผู้จัดการร้าน",
  "พนักงานธรรมดา",
];

export const DEFAULT_BRANCHES: { branch_code: string; branch_name: string }[] = [
  { branch_code: "5400", branch_name: "สาขา 5400" },
  { branch_code: "14613", branch_name: "สาขา 14613" },
  { branch_code: "16344", branch_name: "สาขา 16344" },
  { branch_code: "19051", branch_name: "สาขา 19051" },
  { branch_code: "19266", branch_name: "สาขา 19266" },
  { branch_code: "19998", branch_name: "สาขา 19998" },
  { branch_code: "24209", branch_name: "สาขา 24209" },
];

export const SHIFT_LABELS: Record<ShiftType, string> = {
  morning: "เช้า",
  afternoon: "บ่าย",
  night: "ดึก",
  total: "รวมทั้งวัน",
};

export const EDITABLE_SHIFTS: EditableShiftType[] = [
  "morning",
  "afternoon",
  "night",
];

export const ALL_SHIFTS: ShiftType[] = [
  "morning",
  "afternoon",
  "night",
  "total",
];

export function positionToRole(position: UserPosition): UserRole {
  if (position === "Admin") return "admin";
  if (position === "FC") return "fc";
  if (position === "ผู้จัดการร้าน") return "mg";
  return "user";
}

export function roleLabel(role: UserRole): string {
  switch (role) {
    case "admin":
      return "Admin (ผู้ดูแลระบบ)";
    case "fc":
      return "FC";
    case "mg":
      return "MG (ผู้จัดการ)";
    default:
      return "ผู้ใช้งานปกติ";
  }
}

export function compareBranchCodes(a: string, b: string): number {
  const numA = Number(a);
  const numB = Number(b);
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
    return numA - numB;
  }
  return a.localeCompare(b, "th", { numeric: true, sensitivity: "base" });
}

export function getBangkokToday(): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

export function isValidDateStr(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

export function daysBetween(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split("-").map(Number);
  const [ty, tm, td] = toDate.split("-").map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function formatThaiDateShort(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("th-TH", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(dt);
}

export function formatThaiDateFull(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("th-TH", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

export function parseNullableNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim().replace(/,/g, "");
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function formatNumberCell(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  return val.toLocaleString("th-TH", { maximumFractionDigits: 2 });
}

export function sumNullable(values: (number | null | undefined)[]): number | null {
  let hasAny = false;
  let total = 0;
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) {
      hasAny = true;
      total += v;
    }
  }
  return hasAny ? Math.round(total * 100) / 100 : null;
}

export function isGmailAddress(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return /^[^\s@]+@gmail\.com$/.test(normalized);
}

export function maxHistoryDaysForRole(role: UserRole): number | null {
  if (role === "admin") return null;
  if (role === "fc") return 30;
  if (role === "mg") return 7;
  return 7;
}

export function resolveCustomRowUnits(input: {
  use_set?: boolean;
  use_baht?: boolean;
}): { value_count: 1 | 2; unit1: string; unit2: string | null } | null {
  const useSet = Boolean(input.use_set);
  const useBaht = Boolean(input.use_baht);
  if (useSet && useBaht) {
    return { value_count: 2, unit1: "ชุด", unit2: "บาท" };
  }
  if (useSet) {
    return { value_count: 1, unit1: "ชุด", unit2: null };
  }
  if (useBaht) {
    return { value_count: 1, unit1: "บาท", unit2: null };
  }
  return null;
}

export const DEFAULT_RETENTION_DAYS = 730;
export const ALLOWED_RETENTION_DAYS = [365, 730] as const;
export const MIN_RETENTION_DAYS = 365;
export const AUTO_RETENTION_SCHEDULE_LABEL =
  "อัตโนมัติวันที่ 1 ของทุกเดือน เวลา 03:00 น. (เก็บข้อมูลย้อนหลัง 2 ปี)";

export function estimateStorageKb(counts: {
  salesEntries: number;
  shiftSubmissions: number;
  dailySheetRows: number;
  productRows: number;
}): number {
  return Math.round(
    (counts.salesEntries * 380 +
      counts.shiftSubmissions * 320 +
      counts.dailySheetRows * 160 +
      counts.productRows * 240) /
      1024
  );
}
