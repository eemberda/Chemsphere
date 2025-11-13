# URGENT: Run This SQL in Supabase to Fix Super Admin Access

## Step-by-Step Instructions

### 1. Go to Supabase Dashboard
Visit: https://app.supabase.com

### 2. Select Your Project
Click on your "Chemsphere" project

### 3. Open SQL Editor
On the left sidebar, click **SQL Editor**

### 4. Create New Query
Click the **New Query** button (or press Cmd+Enter)

### 5. Copy and Paste This SQL

```sql
-- Update the users table to allow super_admin role
ALTER TABLE public.users
DROP CONSTRAINT users_role_check;

ALTER TABLE public.users
ADD CONSTRAINT users_role_check 
CHECK (role IN ('admin', 'user', 'super_admin'));
```

### 6. Run the Query
- Click **Run** button (or press Cmd+Enter)
- Wait for success message

### 7. Verify the Fix
After running the SQL:
1. Go back to your app
2. **Clear browser cache** (Ctrl+Shift+Delete or Cmd+Shift+Delete on Mac)
3. Refresh the page (F5 or Cmd+R)
4. The super_admin should now have access

---

## What This Does

The database was rejecting the 'super_admin' role because the CHECK constraint only allowed 'admin' and 'user'. This SQL updates the constraint to also allow 'super_admin'.

## Why This Matters

Without this change:
- UserManagement can show the role selector UI
- You can click "Super Admin" 
- But the database rejects it and keeps the role as 'admin'
- RouteGuard can't recognize it as super_admin
- Access denied error appears

With this change:
- Role is properly stored in the database
- AuthContext fetches the correct 'super_admin' role
- RouteGuard recognizes isAdminOrSuperAdmin as true
- Full admin access is granted

---

## Troubleshooting

If you get an error like "constraint does not exist", try this instead:

```sql
ALTER TABLE public.users
DROP CONSTRAINT IF EXISTS users_role_check;

ALTER TABLE public.users
ADD CONSTRAINT users_role_check 
CHECK (role IN ('admin', 'user', 'super_admin'));
```

If you still have issues, check the current constraint with:

```sql
-- View the current constraint
SELECT constraint_name, constraint_type 
FROM information_schema.table_constraints 
WHERE table_name = 'users';
```

Then look for one that mentions 'role' - that's the one you need to drop.

---

**DO THIS NOW and let me know when it's done!** 🚀
