import { createContext, useContext, useEffect, useState } from 'react';
import { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { useWebODMStore } from '../stores/webodmStore';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, name: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const loadFromSupabase = useWebODMStore((s) => s.loadFromSupabase);

  useEffect(() => {
    // Set up the auth state listener first so we catch TOKEN_REFRESHED events
    // that fire while the initial getSession() is still in flight.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || event === 'USER_DELETED') {
        setUser(null);
      } else if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') {
        setUser(session?.user ?? null);
        (async () => { await loadFromSupabase(); })();
      } else if (event === 'INITIAL_SESSION') {
        // Handled below in the async initializer
      } else {
        setUser(session?.user ?? null);
      }
    });

    const init = async () => {
      try {
        const { data: { session }, error } = await supabase.auth.getSession();

        if (error || !session) {
          setUser(null);
          setLoading(false);
          return;
        }

        const now = Math.floor(Date.now() / 1000);
        const accessExpired = session.expires_at ? session.expires_at < now : false;

        if (accessExpired) {
          // Access token is expired — try to refresh using the refresh token
          const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
          if (refreshErr || !refreshed.session) {
            // Refresh token is also dead — force full sign-out
            console.warn('[AuthContext] Both tokens expired, signing out:', refreshErr?.message);
            await supabase.auth.signOut();
            setUser(null);
          } else {
            setUser(refreshed.session.user);
            loadFromSupabase();
          }
        } else {
          setUser(session.user);
          // Proactively refresh to ensure the token is fresh on mount
          supabase.auth.refreshSession().catch(() => { /* non-fatal */ });
          loadFromSupabase();
        }
      } finally {
        setLoading(false);
      }
    };

    init();

    return () => subscription.unsubscribe();
  }, [loadFromSupabase]);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  const signUp = async (email: string, password: string, name: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name }
      }
    });
    if (error) throw error;
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
