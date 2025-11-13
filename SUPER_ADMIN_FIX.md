# Super Admin Role Fix - Database Migration Required

## Problem
The super_admin role was added to the frontend code but the database schema didn't include it in the CHECK constraint for the `role` column. This caused:
- `updateRole(userId, 'super_admin')` to fail silently or be rejected
- Super admin users couldn't be created in the database

## Solution
The database `users` table's role constraint needs to be updated to allow 'super_admin':

**FROM:**
```sql
role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
```

**TO:**
```sql
role TEXT NOT NULL CHECK (role IN ('admin', 'user', 'super_admin')),
```

## How to Apply the Migration

### Option 1: Using Supabase Dashboard (RECOMMENDED)
1. Go to https://app.supabase.com
2. Select your project (Chemsphere)
3. Navigate to **SQL Editor**
4. Click **New Query**
5. Copy and paste the SQL below:

```sql
-- Update role constraint to allow super_admin
ALTER TABLE public.users
DROP CONSTRAINT users_role_check;

ALTER TABLE public.users
ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'user', 'super_admin'));
```

6. Click **Run** (or press Cmd+Enter)
7. You should see a success message

### Option 2: Using CLI (if you have supabase CLI installed)
```bash
cd c:\Users\mypc\Documents\GitHub\SRC\Chemsphere
supabase migration up
```

## Verification
After applying the migration, you should:
1. In UserManagement, change a user's role to "Super Admin"
2. That user should now have full admin access
3. RouteGuard should no longer deny access to super_admin users
4. All admin features should be available

## Additional Changes Made
- Updated `init.sql` to include 'super_admin' in the constraint from the start
- Updated all RLS policies to recognize 'super_admin' as an admin-level role:
  - Users table: Admins/Super Admins can view all profiles
  - Chemicals table: Admins/Super Admins can insert and update
  - Equipment table: Admins/Super Admins can insert and update  
  - Audit logs: Admins/Super Admins can view
- Created a new migration file `add_super_admin_role.sql` for version control

## Files Modified
- `supabase/migrations/init.sql` - Updated constraint and RLS policies
- `supabase/migrations/add_super_admin_role.sql` - New migration for database update
