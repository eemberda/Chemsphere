-- Equipment-only RLS policy fixes
-- Scope: public.equipment table only

-- Ensure RLS enabled
ALTER TABLE public.equipment ENABLE ROW LEVEL SECURITY;

-- Replace INSERT policy to use public.users.role instead of JWT claims
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'equipment' AND policyname = 'Only admins can insert equipment'
  ) THEN
    EXECUTE 'DROP POLICY "Only admins can insert equipment" ON public.equipment';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'equipment' AND policyname = 'Admins/users can insert equipment'
  ) THEN
    EXECUTE 'CREATE POLICY "Admins/users can insert equipment" ON public.equipment FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
  END IF;
END $$;

-- Replace UPDATE policy similarly
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'equipment' AND policyname = 'Only admins can update equipment'
  ) THEN
    EXECUTE 'DROP POLICY "Only admins can update equipment" ON public.equipment';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'equipment' AND policyname = 'Admins/users can update equipment'
  ) THEN
    EXECUTE 'CREATE POLICY "Admins/users can update equipment" ON public.equipment FOR UPDATE USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
  END IF;
END $$;

-- Ensure DELETE policy exists (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE schemaname = 'public' AND tablename = 'equipment' AND policyname = 'Admins can delete equipment'
  ) THEN
    EXECUTE 'CREATE POLICY "Admins can delete equipment" ON public.equipment FOR DELETE USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN (''admin'',''user'')))';
  END IF;
END $$;
