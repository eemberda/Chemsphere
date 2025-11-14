// src/contexts/AuthContext.jsx
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase/supabaseClient';

const AuthContext = createContext();

const getUserProfile = async (userId) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('role, verified, active')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.warn('Error fetching user profile:', error);
      return { role: 'user', verified: false, active: false };
    }

    console.log('Raw user profile from DB:', data);

    return {
      role: data?.role ?? 'user',
      verified: data?.verified ?? false,
      active: data?.active ?? false
    };
  } catch (error) {
    console.error('Error in getUserProfile:', error);
    return { role: 'user', verified: false, active: false };
  }
};

const ensureUserInDatabase = async (user) => {
  try {
    console.log('🔄 Ensuring user exists in database:', user.email);

    const { data: existingUser, error: fetchError } = await supabase
      .from('users')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (fetchError && fetchError.code !== 'PGRST116') {
      console.warn('Error checking existing user:', fetchError);
    }

    if (!existingUser) {
      console.log('👤 Creating new user in public.users table...');

      const username =
        user.user_metadata?.username ||
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        user.email?.split('@')[0] ||
        `user_${user.id.slice(0, 8)}`;

      const userData = {
        id: user.id,
        username,
        email: user.email,
        role: 'user',
        active: true,
        verified: user.user_metadata?.verified ?? false
      };

      const { data, error } = await supabase
        .from('users')
        .insert([userData])
        .select()
        .single();

      if (error) {
        if (error.code === '23505') {
          console.log('✅ User already exists (likely from trigger)');
          const { data: existing } = await supabase
            .from('users')
            .select('*')
            .eq('id', user.id)
            .single();
          return existing;
        }
        console.error('❌ Error creating user:', error);
        return null;
      }

      console.log('✅ New user created in public.users table');
      return data;
    }

    console.log('✅ User already exists in public.users table');
    return existingUser;
  } catch (error) {
    console.error('❌ Error ensuring user in database:', error);
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [userRole, setUserRole] = useState('user');
  const [userVerified, setUserVerified] = useState(false);
  const [userActive, setUserActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [initialized, setInitialized] = useState(false);

  const isUpdatingRef = useRef(false);
  const isLoggingOutRef = useRef(false);

  const clearAuthState = () => {
    console.log('🧹 Clearing auth state');
    setUser(null);
    setUserRole('user');
    setUserVerified(false);
    setUserActive(false);
    setError(null);
  };

  const updateUserState = async (currentUser) => {
    if (isUpdatingRef.current || isLoggingOutRef.current) return;

    isUpdatingRef.current = true;
    try {
      if (!currentUser) {
        clearAuthState();
        return;
      }

      console.log('👤 Updating user state for:', currentUser.email);
      await ensureUserInDatabase(currentUser);

      const profile = await getUserProfile(currentUser.id);

      setUser(currentUser);
      setUserRole(profile.role);
      setUserVerified(profile.verified);
      setUserActive(profile.active);
      setError(null);

      // DEBUG: log user verification & active status
      console.log('📝 Supabase user status:', {
        email: currentUser.email,
        role: profile.role,
        verified: profile.verified,
        active: profile.active
      });

    } catch (err) {
      console.error('❌ updateUserState error:', err);
      setError(err.message);
    } finally {
      isUpdatingRef.current = false;
    }
  };

  useEffect(() => {
    let mounted = true;
    let subscription = null;

    const initializeAuth = async () => {
      try {
        console.log('🔄 Initializing auth...');
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;

        if (mounted && session?.user) await updateUserState(session.user);
        else clearAuthState();

        const { data } = supabase.auth.onAuthStateChange(async (event, session) => {
          console.log('🔄 Auth event:', event, session?.user?.email);

          if (!mounted) return;

          if (isLoggingOutRef.current && event === 'SIGNED_OUT') {
            console.log('✅ Logout complete');
            isLoggingOutRef.current = false;
            clearAuthState();
            setLoading(false);
            return;
          }

          try {
            switch (event) {
              case 'SIGNED_IN':
              case 'USER_UPDATED':
                if (session?.user) await updateUserState(session.user);
                break;
              case 'SIGNED_OUT':
                clearAuthState();
                break;
              case 'TOKEN_REFRESHED':
                if (session?.user && user?.id === session.user.id) setUser(session.user);
                break;
            }
          } catch (err) {
            console.error('❌ Auth listener error:', err);
            setError(err.message);
          } finally {
            setLoading(false);
          }
        });

        subscription = data.subscription;
      } catch (err) {
        console.error('❌ Auth initialization failed:', err);
        clearAuthState();
        setError(err.message);
      } finally {
        if (mounted) {
          setLoading(false);
          setInitialized(true);
        }
      }
    };

    initializeAuth();

    return () => {
      mounted = false;
      if (subscription) subscription.unsubscribe();
    };
  }, []);

  const loginWithGoogle = async () => {
    try {
      setLoading(true);
      setError(null);
      await supabase.auth.signOut();
      await new Promise(resolve => setTimeout(resolve, 300));
      const redirectUrl = `${window.location.origin}/auth/callback`;
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: redirectUrl }
      });
      if (error) throw error;
      return data;
    } catch (err) {
      console.error('❌ Google login failed:', err);
      setError(err.message);
      setLoading(false);
      throw err;
    }
  };

  const logout = async () => {
    try {
      isLoggingOutRef.current = true;
      setLoading(true);
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      clearAuthState();
      localStorage.removeItem('supabase.auth.token');
      sessionStorage.clear();
    } catch (err) {
      console.error('❌ Logout failed:', err);
      setError(err.message);
      clearAuthState();
    } finally {
      isLoggingOutRef.current = false;
      setLoading(false);
    }
  };

  const clearError = () => setError(null);

  const canAccess = () => user && userVerified && userActive;
  const isAdmin = () => user && userRole === 'admin' && userVerified && userActive;
  const isAdminOrSuperAdmin = () =>
    user && (userRole === 'admin' || userRole === 'super_admin') && userVerified && userActive;
  const isLockedOut = () => user && (!userVerified || !userActive);

  if (!initialized) {
    return (
      <div className="app-loading">
        <div className="spinner"></div>
        <p>Initializing authentication...</p>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{
      user,
      userRole,
      userVerified,
      userActive,
      loading,
      error,
      isLockedOut: isLockedOut(),
      canAccess: canAccess(),
      isAdmin: isAdmin(),
      isAdminOrSuperAdmin: isAdminOrSuperAdmin(),
      loginWithGoogle,
      logout,
      clearError
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
