export type UserRole = "admin" | "fc" | "mg" | "user";

export type UserPosition =
  | "Admin"
  | "FC"
  | "ผู้จัดการร้าน"
  | "ผู้ช่วยผู้จัดการร้าน"
  | "พนักงานธรรมดา";

export type SignupPosition = Exclude<UserPosition, "Admin">;

export type ShiftType = "morning" | "afternoon" | "night" | "total";
export type EditableShiftType = "morning" | "afternoon" | "night";

export interface Branch {
  branch_code: string;
  branch_name: string;
  is_active: boolean;
  created_at: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  position: UserPosition;
  role: UserRole;
  branch_code: string | null;
  is_banned: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductRow {
  id: string;
  name: string;
  is_fixed: boolean;
  value_count: 1 | 2;
  unit1: string;
  unit2: string | null;
  sort_order: number;
  carry_over: boolean;
  created_for_date: string | null;
  stopped_after_date: string | null;
  created_by: string | null;
  created_at: string;
}

export interface DailySheetRow {
  sale_date: string;
  row_id: string;
  is_deleted: boolean;
  sort_order: number;
}

export interface ShiftSubmission {
  id: string;
  sale_date: string;
  branch_code: string;
  shift: ShiftType;
  submitted_by: string | null;
  submitted_by_name?: string | null;
  submitted_at: string;
  updated_by: string | null;
  updated_by_name?: string | null;
  updated_at: string;
}

export interface SalesEntry {
  sale_date: string;
  branch_code: string;
  shift: ShiftType;
  row_id: string;
  val1: number | null;
  val2: number | null;
  updated_at?: string;
}

export interface EntryInput {
  row_id: string;
  val1: number | null;
  val2: number | null;
}

export interface DailySalesPayload {
  date: string;
  rows: ProductRow[];
  branches: Branch[];
  submissions: ShiftSubmission[];
  entries: SalesEntry[];
  viewerRole: UserRole;
  viewerBranch: string | null;
}

export interface ShiftComparisonPoint {
  branch_code: string;
  branch_name: string;
  morning: number | null;
  afternoon: number | null;
  night: number | null;
  total: number | null;
  morning_val2?: number | null;
  afternoon_val2?: number | null;
  night_val2?: number | null;
  total_val2?: number | null;
}

export interface DailyTrendPoint {
  date: string;
  label: string;
  values: Record<string, number | null>;
}

export interface ProductComparisonPoint {
  branch_code: string;
  branch_name: string;
  val1: number | null;
  val2: number | null;
}

export interface ChartsPayload {
  date: string;
  startDate: string;
  endDate: string;
  effectiveDays: number;
  maxHistoryDays: number | null;
  selectedRow: ProductRow;
  shiftMetricRow: ProductRow;
  selectedShift: ShiftType;
  availableRows: ProductRow[];
  branches: Branch[];
  shiftComparison: ShiftComparisonPoint[];
  dailyTotalsForDate: ProductComparisonPoint[];
  dailyTrend: DailyTrendPoint[];
  productComparison: ProductComparisonPoint[];
  dateEntries?: SalesEntry[];
}

export interface SheetPayload {
  date: string;
  branches: Branch[];
  rows: ProductRow[];
  submissions: ShiftSubmission[];
  entries: SalesEntry[];
  availableDates: string[];
  maxHistoryDays: number | null;
  googleSheetsConfigured: boolean;
}

export interface RetentionCleanupPreview {
  retentionDays: number;
  cutoffDate: string;
  countsToDelete: {
    salesEntries: number;
    shiftSubmissions: number;
    dailySheetRows: number;
    stoppedProductRows: number;
    total: number;
  };
  currentTotals: {
    salesEntries: number;
    shiftSubmissions: number;
    dailySheetRows: number;
    productRows: number;
    estimatedStorageKb: number;
  };
  oldestSaleDate: string | null;
  autoCleanupSchedule: string;
}

export interface RetentionCleanupResult {
  retentionDays: number;
  cutoffDate: string;
  deleted: {
    salesEntries: number;
    shiftSubmissions: number;
    dailySheetRows: number;
    stoppedProductRows: number;
    total: number;
  };
  executedAt: string;
}
