import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase/supabaseClient';
import { useAuth } from '../contexts/AuthContext';

const AdminDebug = () => {
  const { user } = useAuth();
  const [sessionInfo, setSessionInfo] = useState(null);
  const [userRow, setUserRow] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadDebug = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) {
        console.warn('getSession error', sessionError);
      }

      setSessionInfo(sessionData || null);

      const uid = sessionData?.session?.user?.id || user?.id;
      if (!uid) {
        setUserRow(null);
        setLoading(false);
        return;
      }

      const { data, error: dbError } = await supabase
        .from('users')
        .select('*')
        .eq('id', uid)
        .maybeSingle();

      if (dbError) {
        setError(dbError.message || String(dbError));
      } else {
        setUserRow(data || null);
      }
    } catch (err) {
      setError(err.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDebug();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="p-6">
      <h2 className="text-xl font-semibold mb-4">Auth / Role Debug</h2>
      <p className="mb-4">This page shows what the client and database report for the signed-in user.</p>

      <div className="mb-4">
        <button onClick={loadDebug} className="form-button">Refresh</button>
      </div>

      {loading && <div className="mb-4">Loading...</div>}

      {error && (
        <div className="error-message mb-4">{error}</div>
      )}

      <div className="mb-4">
        <strong>Client user object:</strong>
        <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 300, overflow: 'auto', background: '#f6f8fa', padding: 12 }}>
          {JSON.stringify(sessionInfo?.session?.user || user || null, null, 2)}
        </pre>
      </div>

      <div className="mb-4">
        <strong>Session object (full):</strong>
        <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 300, overflow: 'auto', background: '#f6f8fa', padding: 12 }}>
          {JSON.stringify(sessionInfo || null, null, 2)}
        </pre>
      </div>

      <div className="mb-4">
        <strong>`public.users` row for this uid:</strong>
        <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 300, overflow: 'auto', background: '#f6f8fa', padding: 12 }}>
          {JSON.stringify(userRow || null, null, 2)}
        </pre>
      </div>

      <div className="mb-4 text-sm text-gray-700">
        - If `userRow.role` is not `admin`, update it in Supabase (only for trusted accounts).
        <br/>- If the `public.users` row is missing, the trigger that inserts profiles may not have fired. You can re-run the profile insert or create the row manually.
      </div>

      <div className="mb-4">
        <strong>Quick SQL to run in Supabase SQL editor (copy/paste):</strong>
        <pre style={{ background: '#f6f8fa', padding: 12 }}>
{`-- Set this user's role to admin (replace <USER_UUID> with the id shown above)
UPDATE public.users SET role = 'admin' WHERE id = '<USER_UUID>';

-- Or verify+activate the account without changing role:
UPDATE public.users SET verified = true, active = true WHERE id = '<USER_UUID>';

-- Confirm the row:
SELECT * FROM public.users WHERE id = '<USER_UUID>';
`}
        </pre>
      </div>
    </div>
  );
};

export default AdminDebug;
