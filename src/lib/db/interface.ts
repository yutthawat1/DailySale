import type {
  Branch,
  ChartsPayload,
  DailySalesPayload,
  EditableShiftType,
  EntryInput,
  ProductRow,
  RetentionCleanupPreview,
  RetentionCleanupResult,
  SheetPayload,
  ShiftSubmission,
  ShiftType,
  UserPosition,
  UserProfile,
  UserRole,
} from "../types";

export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}

export interface CreateUserInput {
  full_name: string;
  email: string;
  password: string;
  position: UserPosition;
  role: UserRole;
  branch_code: string | null;
}

export interface UpdateUserInput {
  full_name?: string;
  email?: string;
  password?: string;
  position?: UserPosition;
  role?: UserRole;
  branch_code?: string | null;
  is_banned?: boolean;
}

export interface ChartsQuery {
  date: string;
  days: number;
  rowId: string;
  shift: ShiftType;
  shiftMetricRowId: string;
  viewer: UserProfile;
}

export interface DataRepository {
  // Auth / Users
  findUserByEmail(email: string): Promise<UserProfile | null>;
  findUserById(id: string): Promise<UserProfile | null>;
  verifyPassword(email: string, password: string): Promise<UserProfile | null>;
  hasAnyFC(): Promise<boolean>;
  listUsers(): Promise<UserProfile[]>;
  createUser(input: CreateUserInput): Promise<UserProfile>;
  updateUser(id: string, input: UpdateUserInput): Promise<UserProfile>;
  deleteUser(id: string): Promise<void>;
  requestPasswordReset(
    email: string,
    redirectTo: string
  ): Promise<{ mode: "email" | "demo"; demoResetUrl?: string }>;
  completePasswordReset(input: {
    access_token?: string;
    token_hash?: string;
    code?: string;
    email?: string;
    otp?: string;
    demo_token?: string;
    new_password: string;
  }): Promise<{ email: string }>;

  // Branches
  listBranches(): Promise<Branch[]>;
  ensureBranch(branchCode: string, branchName?: string): Promise<Branch>;
  deleteBranch(branchCode: string): Promise<void>;

  // Product Rows
  getActiveRowsForDate(date: string): Promise<ProductRow[]>;
  createCustomRow(input: {
    name: string;
    sale_date: string;
    carry_over: boolean;
    value_count: 1 | 2;
    unit1: string;
    unit2: string | null;
    created_by: string;
  }): Promise<ProductRow>;
  updateCustomRow(
    rowId: string,
    input: {
      name?: string;
      value_count?: 1 | 2;
      unit1?: string;
      unit2?: string | null;
      carry_over?: boolean;
    }
  ): Promise<ProductRow>;
  deleteCustomRowForDate(rowId: string, saleDate: string): Promise<void>;

  // Daily Sales & Submissions
  getDailySales(date: string, viewer: UserProfile, branchFilter?: string | null): Promise<DailySalesPayload>;
  submitShift(input: {
    sale_date: string;
    branch_code: string;
    shift: EditableShiftType;
    entries: EntryInput[];
    user: UserProfile;
  }): Promise<{ submission: ShiftSubmission; totalSubmission: ShiftSubmission | null }>;
  updateShift(input: {
    sale_date: string;
    branch_code: string;
    shift: EditableShiftType;
    entries: EntryInput[];
    user: UserProfile;
  }): Promise<{ submission: ShiftSubmission; totalSubmission: ShiftSubmission | null }>;

  // Charts & Sheet
  getChartsData(query: ChartsQuery): Promise<ChartsPayload>;
  getSheetData(date: string, viewer: UserProfile): Promise<SheetPayload>;

  // Data Retention / Cleanup
  getRetentionPreview(retentionDays: number): Promise<RetentionCleanupPreview>;
  cleanupOldSalesData(retentionDays: number): Promise<RetentionCleanupResult>;
}
