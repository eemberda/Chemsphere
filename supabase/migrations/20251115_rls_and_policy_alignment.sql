-- Align RLS and policies with service requirements
-- Safe to run multiple times; uses IF EXISTS checks and CREATE OR REPLACE

-- =====================================================
-- 1. CREATE TABLES IF NOT EXIST
-- =====================================================

-- Create opened_chemicals table if it doesn't exist
CREATE TABLE IF NOT EXISTS public.opened_chemicals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    chemical_id uuid NOT NULL REFERENCES public.chemicals(id) ON DELETE CASCADE,
    remaining_amount numeric NOT NULL CHECK (remaining_amount >= 0),
    number_of_opened_bottles integer NOT NULL DEFAULT 1 CHECK (number_of_opened_bottles >= 1),
    date_opened date NOT NULL DEFAULT CURRENT_DATE,
    location text,
    notes text,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    CONSTRAINT unique_opened_chemical_per_day UNIQUE (chemical_id, date_opened)
);

-- Create expired_chemicals table if it doesn't exist
CREATE TABLE IF NOT EXISTS public.expired_chemicals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    chemical_id uuid NOT NULL REFERENCES public.chemicals(id) ON DELETE CASCADE,
    expiration_date date NOT NULL,
    quantity integer NOT NULL CHECK (quantity > 0),
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now(),
    CONSTRAINT unique_expired_chemical UNIQUE (chemical_id, expiration_date)
);

-- =====================================================
-- 2. ENABLE RLS
-- =====================================================

-- Enable RLS on opened_chemicals and expired_chemicals if not already
ALTER TABLE IF EXISTS public.opened_chemicals ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.expired_chemicals ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.usage_logs ENABLE ROW LEVEL SECURITY;

-- =====================================================
-- 3. CREATE HELPER FUNCTIONS
-- =====================================================

-- Ensure updated_at helper function exists (used by triggers)
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- =====================================================
-- 4. CREATE INDEXES
-- =====================================================

-- Ensure indexes exist for opened_chemicals
CREATE INDEX IF NOT EXISTS idx_opened_chemicals_chemical_id ON public.opened_chemicals(chemical_id);
CREATE INDEX IF NOT EXISTS idx_opened_chemicals_date_opened ON public.opened_chemicals(date_opened);

-- Ensure indexes exist for expired_chemicals
CREATE INDEX IF NOT EXISTS idx_expired_chemicals_chemical_id ON public.expired_chemicals(chemical_id);
CREATE INDEX IF NOT EXISTS idx_expired_chemicals_expiration_date ON public.expired_chemicals(expiration_date);

-- =====================================================
-- 5. CREATE TRIGGERS
-- =====================================================

-- Ensure triggers exist to maintain updated_at
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE t.tgname = 'update_opened_chemicals_updated_at' AND n.nspname = 'public'
    ) THEN
        EXECUTE 'CREATE TRIGGER update_opened_chemicals_updated_at BEFORE UPDATE ON public.opened_chemicals FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()';
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE t.tgname = 'update_expired_chemicals_updated_at' AND n.nspname = 'public'
    ) THEN
        EXECUTE 'CREATE TRIGGER update_expired_chemicals_updated_at BEFORE UPDATE ON public.expired_chemicals FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column()';
    END IF;
END $$;

-- =====================================================
-- 6. CHEMICALS POLICIES (admin and user roles only)
-- =====================================================

DO $$
BEGIN
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'chemicals' AND policyname = 'Only admins can insert chemicals'
) THEN
    EXECUTE 'DROP POLICY "Only admins can insert chemicals" ON public.chemicals';
END IF;
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'chemicals' AND policyname = 'Only admins can update chemicals'
) THEN
    EXECUTE 'DROP POLICY "Only admins can update chemicals" ON public.chemicals';
END IF;
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'chemicals' AND policyname = 'Admins can insert chemicals (profile role)'
) THEN
    EXECUTE 'DROP POLICY "Admins can insert chemicals (profile role)" ON public.chemicals';
END IF;
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'chemicals' AND policyname = 'Admins can update chemicals (profile role)'
) THEN
    EXECUTE 'DROP POLICY "Admins can update chemicals (profile role)" ON public.chemicals';
END IF;
END $$;

CREATE POLICY "Admins can insert chemicals (profile role)"
ON public.chemicals
FOR INSERT
WITH CHECK (EXISTS (
    SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin','user')
));

CREATE POLICY "Admins can update chemicals (profile role)"
ON public.chemicals
FOR UPDATE
USING (EXISTS (
    SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin','user')
));

-- Add DELETE policy for chemicals
DO $$
BEGIN
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'chemicals' AND policyname = 'Admins can delete chemicals (profile role)'
) THEN
    EXECUTE 'DROP POLICY "Admins can delete chemicals (profile role)" ON public.chemicals';
END IF;
END $$;

CREATE POLICY "Admins can delete chemicals (profile role)"
ON public.chemicals
FOR DELETE
USING (EXISTS (
    SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin','user')
));

-- =====================================================
-- 7. EQUIPMENT POLICIES (add DELETE policy)
-- =====================================================

-- Add DELETE policy for equipment
DO $$
BEGIN
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'equipment' AND policyname = 'Admins can delete equipment'
) THEN
    EXECUTE 'DROP POLICY "Admins can delete equipment" ON public.equipment';
END IF;
END $$;

CREATE POLICY "Admins can delete equipment"
ON public.equipment
FOR DELETE
USING (EXISTS (
    SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin','user')
));

-- =====================================================
-- 8. AUDIT LOGS POLICIES
-- =====================================================

-- Audit logs: allow INSERT for authenticated users (view restricted by existing policy)
DO $$
BEGIN
IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'audit_logs' AND policyname = 'Users can insert audit logs'
) THEN
    EXECUTE 'CREATE POLICY "Users can insert audit logs" ON public.audit_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL)';
END IF;
END $$;

-- =====================================================
-- 9. USAGE LOGS POLICIES
-- =====================================================

-- Usage logs: allow INSERT and DELETE for authenticated users
DO $$
BEGIN
IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'usage_logs' AND policyname = 'Users can create usage logs'
) THEN
    EXECUTE 'CREATE POLICY "Users can create usage logs" ON public.usage_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL)';
END IF;

-- Add DELETE policy for usage_logs
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'usage_logs' AND policyname = 'Users can delete usage logs'
) THEN
    EXECUTE 'DROP POLICY "Users can delete usage logs" ON public.usage_logs';
END IF;
END $$;

CREATE POLICY "Users can delete usage logs"
ON public.usage_logs
FOR DELETE
USING (EXISTS (
    SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin','user')
));

-- Add UPDATE policy for usage_logs
DO $$
BEGIN
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'usage_logs' AND policyname = 'Users can update usage logs'
) THEN
    EXECUTE 'DROP POLICY "Users can update usage logs" ON public.usage_logs';
END IF;
END $$;

CREATE POLICY "Users can update usage logs"
ON public.usage_logs
FOR UPDATE
USING (EXISTS (
    SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin','user')
));

-- Enable RLS and add policies for junction tables if they exist
DO $$
BEGIN
    -- Enable RLS on junction tables
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'usage_log_equipment') THEN
        ALTER TABLE public.usage_log_equipment ENABLE ROW LEVEL SECURITY;
        
        -- Allow users to manage junction table entries
        EXECUTE 'DROP POLICY IF EXISTS "Users can manage usage_log_equipment" ON public.usage_log_equipment';
        EXECUTE 'CREATE POLICY "Users can manage usage_log_equipment" ON public.usage_log_equipment FOR ALL USING (auth.uid() IS NOT NULL)';
    END IF;
    
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'chemical_usage') THEN
        ALTER TABLE public.chemical_usage ENABLE ROW LEVEL SECURITY;
        
        -- Allow users to manage junction table entries
        EXECUTE 'DROP POLICY IF EXISTS "Users can manage chemical_usage" ON public.chemical_usage';
        EXECUTE 'CREATE POLICY "Users can manage chemical_usage" ON public.chemical_usage FOR ALL USING (auth.uid() IS NOT NULL)';
    END IF;
END $$;

-- =====================================================
-- 10. OPENED_CHEMICALS POLICIES
-- =====================================================

-- opened_chemicals policies
DO $$
BEGIN
IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'opened_chemicals' AND policyname = 'Users can view opened chemicals'
) THEN
    EXECUTE 'CREATE POLICY "Users can view opened chemicals" ON public.opened_chemicals FOR SELECT USING (true)';
END IF;
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'opened_chemicals' AND policyname = 'Admins can insert opened chemicals'
) THEN
    EXECUTE 'DROP POLICY "Admins can insert opened chemicals" ON public.opened_chemicals';
END IF;
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'opened_chemicals' AND policyname = 'Admins can update opened chemicals'
) THEN
    EXECUTE 'DROP POLICY "Admins can update opened chemicals" ON public.opened_chemicals';
END IF;
EXECUTE 'CREATE POLICY "Admins can insert opened chemicals" ON public.opened_chemicals FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
EXECUTE 'CREATE POLICY "Admins can update opened chemicals" ON public.opened_chemicals FOR UPDATE USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
END $$;

-- =====================================================
-- 11. EXPIRED_CHEMICALS POLICIES
-- =====================================================

-- expired_chemicals policies
DO $$
BEGIN
IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'expired_chemicals' AND policyname = 'Users can view expired chemicals'
) THEN
    EXECUTE 'CREATE POLICY "Users can view expired chemicals" ON public.expired_chemicals FOR SELECT USING (true)';
END IF;
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'expired_chemicals' AND policyname = 'Admins can insert expired chemicals'
) THEN
    EXECUTE 'DROP POLICY "Admins can insert expired chemicals" ON public.expired_chemicals';
END IF;
IF EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'expired_chemicals' AND policyname = 'Admins can update expired chemicals'
) THEN
    EXECUTE 'DROP POLICY "Admins can update expired chemicals" ON public.expired_chemicals';
END IF;
EXECUTE 'CREATE POLICY "Admins can insert expired chemicals" ON public.expired_chemicals FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
EXECUTE 'CREATE POLICY "Admins can update expired chemicals" ON public.expired_chemicals FOR UPDATE USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
END $$;

-- =====================================================
-- MIGRATION SUMMARY
-- =====================================================
-- This migration:
-- 1. Creates opened_chemicals and expired_chemicals tables if they don't exist
-- 2. Enables RLS on all tracking tables
-- 3. Creates helper functions, indexes, and triggers
-- 4. Sets up policies for admin/user roles (NO super_admin)
-- 5. Adds DELETE policies for chemicals and equipment (CRITICAL FIX)
-- 6. Allows authenticated users to insert audit logs and usage logs
-- 7. Allows all users to view opened/expired chemicals
-- 8. Allows admin/user to insert/update opened/expired chemicals
--
-- Safe to run multiple times - uses IF EXISTS/IF NOT EXISTS checks
-- =====================================================
