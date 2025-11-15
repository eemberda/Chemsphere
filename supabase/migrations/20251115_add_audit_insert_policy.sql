-- Minimal migration: enable INSERTs into audit_logs so chemical adds are recorded
-- Scope: audit_logs only. No other tables or modules are modified.

-- Ensure RLS is enabled (safe if already enabled)
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Allow any authenticated user to insert audit logs
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'audit_logs' AND policyname = 'Users can insert audit logs'
  ) THEN
    EXECUTE 'CREATE POLICY "Users can insert audit logs" ON public.audit_logs FOR INSERT WITH CHECK (auth.uid() IS NOT NULL)';
  END IF;
END $$;
