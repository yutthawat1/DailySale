-- ============================================================================
-- DailySale Multi-Branch Daily Sales Schema for Supabase (PostgreSQL)
-- Run this entire script in your Supabase SQL Editor.
-- ============================================================================

-- 1. Branches Table (เลขสาขา เรียงจากน้อยไปมาก)
CREATE TABLE IF NOT EXISTS public.branches (
  branch_code TEXT PRIMARY KEY,
  branch_name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe migration if an older public.branches table already exists with "name" / "branch_sort_key"
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'branches' AND column_name = 'branch_name'
  ) THEN
    ALTER TABLE public.branches ADD COLUMN branch_name TEXT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'branches' AND column_name = 'name'
  ) THEN
    ALTER TABLE public.branches ALTER COLUMN name DROP NOT NULL;
    EXECUTE 'UPDATE public.branches SET branch_name = name WHERE branch_name IS NULL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'branches' AND column_name = 'branch_sort_key'
  ) THEN
    ALTER TABLE public.branches ALTER COLUMN branch_sort_key DROP NOT NULL;
  END IF;

  UPDATE public.branches
  SET branch_name = 'สาขา ' || branch_code
  WHERE branch_name IS NULL OR btrim(branch_name) = '';

  ALTER TABLE public.branches ALTER COLUMN branch_name SET NOT NULL;
END $$;

-- 2. User Profiles Table (เชื่อมกับ auth.users ของ Supabase Auth)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  position TEXT NOT NULL CHECK (
    position IN ('Admin', 'FC', 'ผู้จัดการร้าน', 'ผู้ช่วยผู้จัดการร้าน', 'พนักงานธรรมดา')
  ),
  role TEXT NOT NULL CHECK (role IN ('admin', 'fc', 'mg', 'user')),
  branch_code TEXT REFERENCES public.branches(branch_code) ON UPDATE CASCADE ON DELETE SET NULL,
  is_banned BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe migration to support new 'mg' role for ผู้จัดการร้าน
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'profiles'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin', 'fc', 'mg', 'user'));

  UPDATE public.profiles
  SET role = 'mg'
  WHERE position = 'ผู้จัดการร้าน' AND role <> 'mg';
END $$;

-- 3. Product Rows Table (11 แถวคงที่ที่ลบไม่ได้ + แถวสินค้าที่ผู้ใช้เพิ่ม/ลบได้)
CREATE TABLE IF NOT EXISTS public.product_rows (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_fixed BOOLEAN NOT NULL DEFAULT false,
  value_count INT NOT NULL CHECK (value_count IN (1, 2)),
  unit1 TEXT NOT NULL,
  unit2 TEXT,
  sort_order INT NOT NULL DEFAULT 100,
  carry_over BOOLEAN NOT NULL DEFAULT false,
  created_for_date DATE,
  stopped_after_date DATE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Daily Sheet Rows (ควบคุมการแสดง/ลบแถวสินค้าแบบรายวัน โดยไม่กระทบวันก่อนหน้า)
CREATE TABLE IF NOT EXISTS public.daily_sheet_rows (
  sale_date DATE NOT NULL,
  row_id TEXT NOT NULL REFERENCES public.product_rows(id) ON DELETE CASCADE,
  is_deleted BOOLEAN NOT NULL DEFAULT false,
  sort_order INT NOT NULL DEFAULT 100,
  PRIMARY KEY (sale_date, row_id)
);

-- 5. Shift Submissions (ล็อกไม่ให้บันทึกผลัดเดิมซ้ำในสาขาและวันเดียวกัน)
CREATE TABLE IF NOT EXISTS public.shift_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_date DATE NOT NULL,
  branch_code TEXT NOT NULL REFERENCES public.branches(branch_code) ON UPDATE CASCADE ON DELETE CASCADE,
  shift TEXT NOT NULL CHECK (shift IN ('morning', 'afternoon', 'night', 'total')),
  submitted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sale_date, branch_code, shift)
);

-- 6. Sales Entries (รองรับค่า NULL เพื่อแยกความต่างระหว่าง "ไม่กรอก" กับ "0")
CREATE TABLE IF NOT EXISTS public.sales_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_date DATE NOT NULL,
  branch_code TEXT NOT NULL REFERENCES public.branches(branch_code) ON UPDATE CASCADE ON DELETE CASCADE,
  shift TEXT NOT NULL CHECK (shift IN ('morning', 'afternoon', 'night', 'total')),
  row_id TEXT NOT NULL REFERENCES public.product_rows(id) ON DELETE CASCADE,
  val1 NUMERIC NULL,
  val2 NUMERIC NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (sale_date, branch_code, shift, row_id)
);

-- ============================================================================
-- Indexes for fast daily/monthly queries
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_sales_entries_date_branch
  ON public.sales_entries (sale_date, branch_code);

CREATE INDEX IF NOT EXISTS idx_sales_entries_date_shift
  ON public.sales_entries (sale_date, shift);

CREATE INDEX IF NOT EXISTS idx_shift_submissions_date_branch
  ON public.shift_submissions (sale_date, branch_code);

CREATE INDEX IF NOT EXISTS idx_daily_sheet_rows_date
  ON public.daily_sheet_rows (sale_date);

-- ============================================================================
-- Pre-seed 11 Fixed (Non-deletable) Product Rows
-- ============================================================================
INSERT INTO public.product_rows (id, name, is_fixed, value_count, unit1, unit2, sort_order, carry_over)
VALUES
  ('fixed_sales',              'ยอดขาย',        true, 1, 'บาท',    NULL,   1,  true),
  ('fixed_card',               'บัตร',          true, 1, 'บาท',    NULL,   2,  true),
  ('fixed_customers',          'ลูกค้า',         true, 1, 'บาท',    NULL,   3,  true),
  ('fixed_per_head',           'ต่อหัว',         true, 1, 'บาท',    NULL,   4,  true),
  ('fixed_cost_writeoff',      'ตัดจ่ายทุน',     true, 2, 'ต้นทุน', 'บาท',  5,  true),
  ('fixed_scheduled_delivery', 'จัดส่งตามรอบ',   true, 2, 'รอบ',    'บาท',  6,  true),
  ('fixed_delivery',           'Delivery',      true, 2, 'รอบ',    'บาท',  7,  true),
  ('fixed_all_select',         'AllSelect',     true, 2, 'แก้ว',   'บาท',  8,  true),
  ('fixed_all_cafe',           'AllCafe',       true, 2, 'แก้ว',   'บาท',  9,  true),
  ('fixed_food_place',         'FoodPlace',     true, 2, 'เสริฟ',  'บาท',  10, true),
  ('fixed_fresh_bakery',       'อบสด',          true, 2, 'ชิ้น',   'บาท',  11, true)
ON CONFLICT (id) DO NOTHING;

-- Starter branches (เลขสาขาทั้งหมด 7 สาขา)
INSERT INTO public.branches (branch_code, branch_name, is_active)
VALUES
  ('5400',  'สาขา 5400',  true),
  ('14613', 'สาขา 14613', true),
  ('16344', 'สาขา 16344', true),
  ('19051', 'สาขา 19051', true),
  ('19266', 'สาขา 19266', true),
  ('19998', 'สาขา 19998', true),
  ('24209', 'สาขา 24209', true)
ON CONFLICT (branch_code) DO UPDATE
SET branch_name = EXCLUDED.branch_name,
    is_active = true;

-- Deactivate older placeholder branches safely without breaking existing FK references
UPDATE public.branches
SET is_active = false
WHERE branch_code NOT IN ('5400', '14613', '16344', '19051', '19266', '19998', '24209');

-- ============================================================================
-- Helper functions for Row Level Security (RLS)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND is_banned = false;
$$;

CREATE OR REPLACE FUNCTION public.current_user_branch()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT branch_code FROM public.profiles WHERE id = auth.uid() AND is_banned = false;
$$;

-- Enable RLS on all tables
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_sheet_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_entries ENABLE ROW LEVEL SECURITY;

-- Branches policies
DROP POLICY IF EXISTS "branches_read_active_users" ON public.branches;
CREATE POLICY "branches_read_active_users" ON public.branches
  FOR SELECT USING (public.current_user_role() IS NOT NULL);

DROP POLICY IF EXISTS "branches_manage_admin_fc" ON public.branches;
CREATE POLICY "branches_manage_admin_fc" ON public.branches
  FOR ALL USING (public.current_user_role() IN ('admin', 'fc'))
  WITH CHECK (public.current_user_role() IN ('admin', 'fc'));

-- Profiles policies
DROP POLICY IF EXISTS "profiles_read_self_or_admin_fc" ON public.profiles;
CREATE POLICY "profiles_read_self_or_admin_fc" ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR public.current_user_role() IN ('admin', 'fc')
    OR (
      public.current_user_role() = 'mg'
      AND branch_code = public.current_user_branch()
      AND role NOT IN ('admin', 'fc')
    )
  );

DROP POLICY IF EXISTS "profiles_update_mg_branch" ON public.profiles;
CREATE POLICY "profiles_update_mg_branch" ON public.profiles
  FOR UPDATE USING (
    public.current_user_role() = 'mg'
    AND branch_code = public.current_user_branch()
    AND role NOT IN ('admin', 'fc')
  )
  WITH CHECK (
    public.current_user_role() = 'mg'
    AND branch_code = public.current_user_branch()
    AND role NOT IN ('admin', 'fc')
  );

DROP POLICY IF EXISTS "profiles_update_fc_mg" ON public.profiles;
CREATE POLICY "profiles_update_fc_mg" ON public.profiles
  FOR UPDATE USING (
    public.current_user_role() = 'fc'
    AND role = 'mg'
  )
  WITH CHECK (
    public.current_user_role() = 'fc'
    AND role = 'mg'
  );

DROP POLICY IF EXISTS "profiles_manage_admin" ON public.profiles;
CREATE POLICY "profiles_manage_admin" ON public.profiles
  FOR ALL USING (public.current_user_role() = 'admin')
  WITH CHECK (public.current_user_role() = 'admin');

-- Product rows policies (shared across branches)
DROP POLICY IF EXISTS "product_rows_read_all_active" ON public.product_rows;
CREATE POLICY "product_rows_read_all_active" ON public.product_rows
  FOR SELECT USING (public.current_user_role() IS NOT NULL);

DROP POLICY IF EXISTS "product_rows_insert_active" ON public.product_rows;
CREATE POLICY "product_rows_insert_active" ON public.product_rows
  FOR INSERT WITH CHECK (public.current_user_role() IS NOT NULL AND is_fixed = false);

DROP POLICY IF EXISTS "product_rows_update_non_fixed" ON public.product_rows;
CREATE POLICY "product_rows_update_non_fixed" ON public.product_rows
  FOR UPDATE USING (public.current_user_role() IS NOT NULL AND is_fixed = false)
  WITH CHECK (public.current_user_role() IS NOT NULL AND is_fixed = false);

-- Daily sheet rows policies
DROP POLICY IF EXISTS "daily_sheet_rows_all_active" ON public.daily_sheet_rows;
CREATE POLICY "daily_sheet_rows_all_active" ON public.daily_sheet_rows
  FOR ALL USING (public.current_user_role() IS NOT NULL)
  WITH CHECK (public.current_user_role() IS NOT NULL);

-- Shift submissions policies
DROP POLICY IF EXISTS "shift_submissions_read_by_role" ON public.shift_submissions;
CREATE POLICY "shift_submissions_read_by_role" ON public.shift_submissions
  FOR SELECT USING (
    public.current_user_role() IN ('admin', 'fc', 'mg')
    OR (public.current_user_role() = 'user' AND branch_code = public.current_user_branch())
  );

DROP POLICY IF EXISTS "shift_submissions_insert_by_role" ON public.shift_submissions;
CREATE POLICY "shift_submissions_insert_by_role" ON public.shift_submissions
  FOR INSERT WITH CHECK (
    public.current_user_role() IN ('admin', 'fc')
    OR (public.current_user_role() IN ('user', 'mg') AND branch_code = public.current_user_branch())
  );

DROP POLICY IF EXISTS "shift_submissions_update_by_role" ON public.shift_submissions;
CREATE POLICY "shift_submissions_update_by_role" ON public.shift_submissions
  FOR UPDATE USING (
    public.current_user_role() IN ('admin', 'fc')
    OR (public.current_user_role() IN ('user', 'mg') AND branch_code = public.current_user_branch())
  )
  WITH CHECK (
    public.current_user_role() IN ('admin', 'fc')
    OR (public.current_user_role() IN ('user', 'mg') AND branch_code = public.current_user_branch())
  );

-- Sales entries policies
DROP POLICY IF EXISTS "sales_entries_read_by_role" ON public.sales_entries;
CREATE POLICY "sales_entries_read_by_role" ON public.sales_entries
  FOR SELECT USING (
    public.current_user_role() IN ('admin', 'fc', 'mg')
    OR (public.current_user_role() = 'user' AND branch_code = public.current_user_branch())
  );

DROP POLICY IF EXISTS "sales_entries_write_by_role" ON public.sales_entries;
CREATE POLICY "sales_entries_write_by_role" ON public.sales_entries
  FOR ALL USING (
    public.current_user_role() IN ('admin', 'fc')
    OR (public.current_user_role() IN ('user', 'mg') AND branch_code = public.current_user_branch())
  )
  WITH CHECK (
    public.current_user_role() IN ('admin', 'fc')
    OR (public.current_user_role() IN ('user', 'mg') AND branch_code = public.current_user_branch())
  );

-- ============================================================================
-- Automatic Data Retention Cleanup (Default: keep 730 days / 2 years)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cleanup_old_sales_data(retention_days INT DEFAULT 730)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cutoff DATE;
  v_deleted_sales INT := 0;
  v_deleted_subs INT := 0;
  v_deleted_sheet_rows INT := 0;
  v_deleted_products INT := 0;
BEGIN
  IF retention_days < 365 THEN
    RAISE EXCEPTION 'retention_days must be at least 365 days';
  END IF;

  v_cutoff := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date - retention_days;

  DELETE FROM public.sales_entries
  WHERE sale_date < v_cutoff;
  GET DIAGNOSTICS v_deleted_sales = ROW_COUNT;

  DELETE FROM public.shift_submissions
  WHERE sale_date < v_cutoff;
  GET DIAGNOSTICS v_deleted_subs = ROW_COUNT;

  DELETE FROM public.daily_sheet_rows
  WHERE sale_date < v_cutoff;
  GET DIAGNOSTICS v_deleted_sheet_rows = ROW_COUNT;

  DELETE FROM public.product_rows pr
  WHERE pr.is_fixed = false
    AND pr.stopped_after_date IS NOT NULL
    AND pr.stopped_after_date < v_cutoff
    AND NOT EXISTS (
      SELECT 1 FROM public.sales_entries se WHERE se.row_id = pr.id
    );
  GET DIAGNOSTICS v_deleted_products = ROW_COUNT;

  RETURN jsonb_build_object(
    'retention_days', retention_days,
    'cutoff_date', v_cutoff,
    'deleted_sales_entries', v_deleted_sales,
    'deleted_shift_submissions', v_deleted_subs,
    'deleted_daily_sheet_rows', v_deleted_sheet_rows,
    'deleted_stopped_product_rows', v_deleted_products,
    'executed_at', now()
  );
END;
$$;

-- Optional Supabase pg_cron schedule (1st of every month at 03:00 Asia/Bangkok = 20:00 UTC)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('dailysale_retention_cleanup')
    WHERE EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'dailysale_retention_cleanup'
    );

    PERFORM cron.schedule(
      'dailysale_retention_cleanup',
      '0 20 1 * *',
      $job$SELECT public.cleanup_old_sales_data(730);$job$
    );
  END IF;
END $$;
