import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment. Create a .env file with these values.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

async function approveUser(userId, makeAdmin = false) {
  try {
    const updates = {
      verified: true,
      active: true,
      updated_at: new Date().toISOString()
    };
    if (makeAdmin) updates.role = 'admin';

    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', userId)
      .select()
      .single();

    if (error) {
      console.error('Failed to update user:', error);
      process.exit(1);
    }

    console.log('User updated successfully:', data);
  } catch (err) {
    console.error('Unexpected error:', err);
    process.exit(1);
  }
}

function printUsage() {
  console.log('Usage: node scripts/approve-user.js <user-id> [--admin]');
  console.log('Requires a .env file with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length < 1) {
    printUsage();
    process.exit(1);
  }

  const userId = args[0];
  const makeAdmin = args.includes('--admin');
  await approveUser(userId, makeAdmin);
}

main();
