-- Usage logs-only RLS policy fixes
-- Scope: public.usage_logs table only

-- Ensure RLS enabled
ALTER TABLE public.usage_logs ENABLE ROW LEVEL SECURITY;

-- Replace INSERT policy to use public.users.role instead of JWT claims
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'usage_logs' AND policyname = 'Users can create usage logs'
  ) THEN
    EXECUTE 'DROP POLICY "Users can create usage logs" ON public.usage_logs';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'usage_logs' AND policyname = 'Admins/users can create usage logs'
  ) THEN
    EXECUTE 'CREATE POLICY "Admins/users can create usage logs" ON public.usage_logs FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
  END IF;
END $$;

-- Add UPDATE policy
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'usage_logs' AND policyname = 'Admins/users can update usage logs'
  ) THEN
    EXECUTE 'CREATE POLICY "Admins/users can update usage logs" ON public.usage_logs FOR UPDATE USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
  END IF;
END $$;

-- Add DELETE policy
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'usage_logs' AND policyname = 'Admins/users can delete usage logs'
  ) THEN
    EXECUTE 'CREATE POLICY "Admins/users can delete usage logs" ON public.usage_logs FOR DELETE USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
  END IF;
END $$;
