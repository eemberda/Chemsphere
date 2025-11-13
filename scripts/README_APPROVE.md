Usage: approve-user helper

This script allows you to update a single `public.users` row using your Supabase service role key.

Security: Keep your `SUPABASE_SERVICE_ROLE_KEY` secret. Do NOT commit it to source control.

Steps:

1. Create a `.env` file at the repo root with these values (example):

   SUPABASE_URL=https://xxxx.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJ... (your service role key)

2. Install dependencies (if you haven't already):

   npm install

3. Run the script with the user id you want to update:

   node scripts/approve-user.js <user-id> [--admin]

   - The `--admin` flag will also set `role = 'admin'`.
   - Without `--admin` the script will only set `verified = true` and `active = true`.

Examples:

  node scripts/approve-user.js 5273115a-5173-4f26-b3e1-f4107eb48a45
  node scripts/approve-user.js 5273115a-5173-4f26-b3e1-f4107eb48a45 --admin

If you can't run the script, paste the user id here and I can give you the exact SQL to run in the Supabase SQL editor instead.
