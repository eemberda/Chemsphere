Applying the `super_admin` role migration

If your app shows "Access denied" for a user with `role = 'super_admin'`, follow these steps to update your Supabase database.

1) Quick check inside the app
- Run dev server: `npm run dev`
- Sign in with the affected account
- Visit `/#/debug` to view the session and `public.users` row

2) Apply migration via Supabase SQL editor (recommended)
- Open your Supabase project → SQL Editor
- Copy the contents of `supabase/migrations/20251114_add_super_admin_role_full.sql` from this repo
- Paste and run the SQL

3) Apply migration via Supabase CLI (alternate)
- Ensure you have Supabase CLI installed and logged in
- Link to your project: `supabase link --project-ref <project-ref>`
- Run the SQL file (or add it to your migrations and run your normal migration flow)

4) Verify
- Sign out and sign back in with the user
- Visit `/#/debug` and confirm `public.users` row has `role: 'super_admin'` and the session is present

Notes
- If your hosting uses a different domain, ensure `AuthContext`'s OAuth redirect matches the production URL (we migrated to BrowserRouter using `/auth/callback`).
- If the `public.users` row is missing, the `on_auth_user_created` trigger may not have fired; insert the profile manually using the SQL shown on the debug page.
