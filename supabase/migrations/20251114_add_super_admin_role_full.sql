-- Migration: 2025-11-14 - Add super_admin role and update RLS policies
-- Drops and recreates the users.role CHECK constraint to include 'super_admin'
-- Recreates a set of RLS policies so they consult the public.users table for role checks.

-- 1) Update users.role constraint
ALTER TABLE public.users
DROP CONSTRAINT IF EXISTS users_role_check;

ALTER TABLE public.users
ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'user', 'super_admin'));

-- 2) Ensure RLS is enabled on the relevant tables (safe to run if already enabled)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chemicals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 3) Replace policies to verify role from public.users instead of JWT
-- Users policies
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'Admins can view all profiles') THEN
        DROP POLICY "Admins can view all profiles" ON public.users;
    END IF;
END $$;

CREATE POLICY "Admins can view all profiles"
    ON public.users
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'super_admin')
        )
    );

-- Chemicals policies
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'Only admins can insert chemicals') THEN
        DROP POLICY "Only admins can insert chemicals" ON public.chemicals;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'Only admins can update chemicals') THEN
        DROP POLICY "Only admins can update chemicals" ON public.chemicals;
    END IF;
END $$;

CREATE POLICY "Only admins can insert chemicals"
    ON public.chemicals
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'super_admin')
        )
    );

CREATE POLICY "Only admins can update chemicals"
    ON public.chemicals
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'super_admin')
        )
    );

-- Equipment policies
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'Only admins can insert equipment') THEN
        DROP POLICY "Only admins can insert equipment" ON public.equipment;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'Only admins can update equipment') THEN
        DROP POLICY "Only admins can update equipment" ON public.equipment;
    END IF;
END $$;

CREATE POLICY "Only admins can insert equipment"
    ON public.equipment
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'super_admin')
        )
    );

CREATE POLICY "Only admins can update equipment"
    ON public.equipment
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'super_admin')
        )
    );

-- Audit logs policies
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_policy WHERE polname = 'Only admins can view audit logs') THEN
        DROP POLICY "Only admins can view audit logs" ON public.audit_logs;
    END IF;
END $$;

CREATE POLICY "Only admins can view audit logs"
    ON public.audit_logs
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'super_admin')
        )
    );

-- Done. After running this migration, ensure your Supabase project's Row Level Security (RLS) policies are updated and the target user's row in public.users has role = 'super_admin'.
