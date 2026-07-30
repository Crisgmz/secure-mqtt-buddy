import { createContext, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

export type UserRole = 'admin' | 'empresa';

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  role: UserRole;
  company_name: string | null;
  /** Claves de vista permitidas (src/lib/views.ts). null = todas las de su rol. */
  allowed_views: string[] | null;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  /** true mientras no se confirme lo contrario (antes de correr la migración de roles todos son admin) */
  isAdmin: boolean;
  loading: boolean;
  /** true si el usuario puede abrir la vista con esa clave (ver src/lib/views.ts) */
  canView: (viewKey: string) => boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  user: null,
  profile: null,
  isAdmin: true,
  loading: true,
  canView: () => true,
  signOut: async () => {},
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setLoading(false);
    });

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return;
        const row = data as Record<string, unknown>;
        setProfile({
          id: userId,
          email: (row.email as string) ?? session?.user?.email ?? null,
          full_name: (row.full_name as string) ?? null,
          // Si la columna role aún no existe (migración pendiente), tratamos al usuario como admin
          role: row.role === 'empresa' ? 'empresa' : 'admin',
          company_name: (row.company_name as string) ?? null,
          allowed_views: Array.isArray(row.allowed_views) ? (row.allowed_views as string[]) : null,
        });
      });
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const isAdmin = profile ? profile.role === 'admin' : true;

  // Un admin ve todo; allowed_views null = sin restricción (cuentas previas a
  // la migración). Con lista, solo las claves incluidas.
  const canView = (viewKey: string) => {
    if (isAdmin) return true;
    if (!profile || profile.allowed_views === null) return true;
    return profile.allowed_views.includes(viewKey);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        isAdmin,
        loading,
        canView,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
