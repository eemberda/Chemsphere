-- Chemicals-only RLS policy fixes
-- Scope: public.chemicals table only

-- Ensure RLS enabled
ALTER TABLE public.chemicals ENABLE ROW LEVEL SECURITY;

-- Replace INSERT policy to use public.users.role instead of JWT claims
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'chemicals' AND policyname = 'Only admins can insert chemicals'
  ) THEN
    EXECUTE 'DROP POLICY "Only admins can insert chemicals" ON public.chemicals';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'chemicals' AND policyname = 'Admins/users can insert chemicals'
  ) THEN
    EXECUTE 'CREATE POLICY "Admins/users can insert chemicals" ON public.chemicals FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
  END IF;
END $$;

-- Replace UPDATE policy similarly
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'chemicals' AND policyname = 'Only admins can update chemicals'
  ) THEN
    EXECUTE 'DROP POLICY "Only admins can update chemicals" ON public.chemicals';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'chemicals' AND policyname = 'Admins/users can update chemicals'
  ) THEN
    EXECUTE 'CREATE POLICY "Admins/users can update chemicals" ON public.chemicals FOR UPDATE USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
  END IF;
END $$;

-- Ensure DELETE policy exists (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'chemicals' AND policyname = 'Admins can delete chemicals'
  ) THEN
    EXECUTE 'CREATE POLICY "Admins can delete chemicals" ON public.chemicals FOR DELETE USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
  END IF;
END $$;
