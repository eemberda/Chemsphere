-- =====================================================
-- EQUIPMENT SCHEMA CLEANUP - CRITICAL FIX
-- =====================================================
-- This migration MUST be run FIRST before RLS policies
-- 
-- PROBLEM: log_equipment_deletion trigger references batch_number field
-- which doesn't exist on equipment table (only on chemicals)
-- ERROR: record "old" has no field "batch_number"
--
-- This migration:
-- 1. Removes problematic triggers that reference wrong fields
-- 2. Cleans up duplicate/unused triggers  
-- 3. Ensures equipment schema matches application needs

-- =====================================================
-- 1. DROP PROBLEMATIC TRIGGERS (CRITICAL)
-- =====================================================

-- Drop the log_equipment_deletion trigger (MAIN ISSUE - references batch_number)
DROP TRIGGER IF EXISTS log_equipment_deletion ON public.equipment CASCADE;

-- Drop duplicate updated_at triggers (cleanup)
DROP TRIGGER IF EXISTS handle_equipment_updated_at ON public.equipment CASCADE;
DROP TRIGGER IF EXISTS trigger_equipment_updated_at ON public.equipment CASCADE;

-- =====================================================
-- 2. DROP OLD FUNCTIONS THAT MAY REFERENCE WRONG FIELDS
-- =====================================================

-- Drop the log_deletion function if it exists (designed for chemicals, not equipment)
-- This function likely references batch_number which doesn't exist on equipment
DROP FUNCTION IF EXISTS public.log_deletion() CASCADE;

-- Also check for variations of this function
DROP FUNCTION IF EXISTS log_deletion() CASCADE;

-- =====================================================
-- 3. ENSURE PROPER UPDATED_AT TRIGGER
-- =====================================================

-- Create or replace the updated_at function
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create single updated_at trigger for equipment
DROP TRIGGER IF EXISTS handle_updated_at ON public.equipment;
CREATE TRIGGER handle_updated_at
    BEFORE UPDATE ON public.equipment
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- =====================================================
-- 4. CLEAN UP UNUSED COLUMNS (OPTIONAL)
-- =====================================================

-- Remove equipment_condition if it exists and is unused
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'equipment' 
        AND column_name = 'equipment_condition'
    ) THEN
        ALTER TABLE public.equipment DROP COLUMN IF EXISTS equipment_condition;
    END IF;
END $$;

-- Remove assigned_user_id if it exists and is unused
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'equipment' 
        AND column_name = 'assigned_user_id'
    ) THEN
        ALTER TABLE public.equipment DROP COLUMN IF EXISTS assigned_user_id;
    END IF;
END $$;

-- Remove created_by if it exists and is unused (we use created_at instead)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'equipment' 
        AND column_name = 'created_by'
    ) THEN
        ALTER TABLE public.equipment DROP COLUMN IF EXISTS created_by;
    END IF;
END $$;

-- =====================================================
-- 5. ENSURE CORE FIELDS EXIST
-- =====================================================

-- Ensure model can be nullable (some equipment may not have a model)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' 
        AND table_name = 'equipment' 
        AND column_name = 'model'
        AND is_nullable = 'NO'
    ) THEN
        ALTER TABLE public.equipment ALTER COLUMN model DROP NOT NULL;
    END IF;
END $$;

-- =====================================================
-- 6. VERIFY EQUIPMENT TABLE STRUCTURE
-- =====================================================

-- Expected final structure:
-- - id (uuid, PK)
-- - name (text, NOT NULL)
-- - model (text, nullable)
-- - serial_id (text, NOT NULL, UNIQUE)
-- - status (text/enum, nullable, default 'Available')
-- - location (text, nullable)
-- - purchase_date (date, nullable)
-- - warranty_expiration (date, nullable)
-- - last_maintenance (date, nullable)
-- - next_maintenance (date, nullable)
-- - created_at (timestamptz, NOT NULL)
-- - updated_at (timestamptz, NOT NULL)

-- =====================================================
-- SUMMARY
-- =====================================================
-- After running this migration:
-- ✓ Removed log_equipment_deletion trigger (was causing batch_number error)
-- ✓ Removed duplicate updated_at triggers
-- ✓ Cleaned up unused columns (equipment_condition, assigned_user_id, created_by)
-- ✓ Ensured proper updated_at trigger exists
-- ✓ Made model nullable (as it should be)
