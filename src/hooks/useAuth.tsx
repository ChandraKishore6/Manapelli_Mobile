import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { registerForPushNotificationsAsync } from '../lib/notifications';
import { clearPhotoCache } from '../lib/photoCache';

export interface UserProfile {
  id: string;
  user_id: string;
  bureau_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  dob: string;
  gender: 'male' | 'female' | 'other';
  height?: string | null;
  education?: string | null;
  college?: string | null;
  occupation: string | null;
  employer?: string | null;
  salary: number | null;
  salary_currency: string;
  native_place: string | null;
  current_place: string | null;
  community: string | null;
  community_other?: string | null;
  partner_preferences: string | null;
  allow_cross_bureau?: boolean | null;
  cover_image_path: string | null;
  father_name?: string | null;
  father_occupation?: string | null;
  mother_name?: string | null;
  mother_occupation?: string | null;
  siblings_count?: number | null;
  siblings?: {
    name?: string;
    gender?: string;
    relation?: string;
    marital_status?: string;
    occupation?: string;
  }[] | null;
  brothers?: string | null;
  sisters?: string | null;
  family_values?: string | null;
  family_status?: string | null;
  time_of_birth?: string | null;
  place_of_birth?: string | null;
  marital_status?: string | null;
  complexion?: string | null;
  blood_group?: string | null;
  diet?: string | null;
  languages?: string | null;
  about_me?: string | null;
  religion?: string | null;
  gotra?: string | null;
  rashi?: string | null;
  nakshatra?: string | null;
  manglik?: string | null;
  contact_person?: string | null;
  address?: string | null;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  push_token?: string | null;
}

export interface UserRole {
  role: 'master_admin' | 'bureau_admin' | 'user';
  bureau_id: string | null;
}

interface AuthContextType {
  session: Session | null;
  user: User | null;
  role: UserRole | null;
  profile: UserProfile | null;
  loading: boolean;
  roleLoadError: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  retryAuthData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  role: null,
  profile: null,
  loading: true,
  roleLoadError: false,
  signOut: async () => {},
  refreshProfile: async () => {},
  retryAuthData: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [roleLoadError, setRoleLoadError] = useState(false);
  const requestIdRef = useRef(0);
  const currentLoadedUserIdRef = useRef<string | null>(null);
  const inFlightUserIdRef = useRef<string | null>(null);
  const activeProfileRef = useRef<UserProfile | null>(null);

  useEffect(() => {
    activeProfileRef.current = profile;
  }, [profile]);

  const fetchUserData = async (currentUser: User): Promise<boolean> => {
    const reqId = ++requestIdRef.current;
    inFlightUserIdRef.current = currentUser.id;
    try {
      // 1. Fetch user role
      const { data: rolesData, error: roleError } = await supabase
        .from('user_roles')
        .select('role, bureau_id')
        .eq('user_id', currentUser.id)
        .limit(1);

      if (reqId !== requestIdRef.current) return false;

      if (roleError) {
        console.error('Error fetching user role:', roleError.message);
        setRoleLoadError(true);
      } else {
        setRoleLoadError(false);
        setRole(rolesData && rolesData.length > 0 ? (rolesData[0] as UserRole) : null);
      }

      // 2. Fetch profile details (for members)
      const { data: profilesData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', currentUser.id)
        .limit(1);

      if (reqId !== requestIdRef.current) return false;

      if (profileError) {
        console.error('Error fetching profile:', profileError.message);
      } else if (profilesData && profilesData.length > 0) {
        const prof = profilesData[0] as UserProfile;
        setProfile(prof);
        registerForPushNotificationsAsync(prof.id);
      } else {
        setProfile(null);
      }

      const ok = !roleError && !profileError;
      if (ok && reqId === requestIdRef.current) {
        currentLoadedUserIdRef.current = currentUser.id;
      }
      return ok;
    } catch (err) {
      if (reqId === requestIdRef.current) {
        console.error('Failed to fetch user supplementary data:', err);
        setRoleLoadError(true);
      }
      return false;
    } finally {
      if (reqId === requestIdRef.current) {
        inFlightUserIdRef.current = null;
      }
    }
  };

  const refreshProfile = async () => {
    if (!user) return;
    const { data: profilesData, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('user_id', user.id)
      .limit(1);
    if (!error && profilesData && profilesData.length > 0) {
      setProfile(profilesData[0] as UserProfile);
    }
  };

  const retryAuthData = async () => {
    if (!user) return;
    setLoading(true);
    try {
      await fetchUserData(user);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!mounted) return;
        setSession(session);
        setUser(session?.user ?? null);
        if (session?.user) {
          fetchUserData(session.user).finally(() => {
            if (mounted) setLoading(false);
          });
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error('getSession error:', err);
        if (mounted) setLoading(false);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, currentSession) => {
        if (!mounted) return;
        setSession(currentSession);
        setUser(currentSession?.user ?? null);

        if (currentSession?.user) {
          const uid = currentSession.user.id;
          const alreadyLoaded = currentLoadedUserIdRef.current === uid;
          const alreadyInFlight = inFlightUserIdRef.current === uid;
          if (!alreadyLoaded && !alreadyInFlight) {
            if (event === 'SIGNED_IN') {
              setLoading(true);
              try {
                await fetchUserData(currentSession.user);
              } finally {
                if (mounted) setLoading(false);
              }
            } else {
              await fetchUserData(currentSession.user);
            }
          }
        } else {
          requestIdRef.current += 1;
          currentLoadedUserIdRef.current = null;
          inFlightUserIdRef.current = null;
          setRole(null);
          setProfile(null);
          setRoleLoadError(false);
          setLoading(false);
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    setLoading(true);
    const profId = activeProfileRef.current?.id;
    try {
      if (profId) {
        await supabase.from('profiles').update({ push_token: null }).eq('id', profId);
      }
    } catch {
      // non-fatal
    }
    try {
      await clearPhotoCache();
    } catch {
      // non-fatal
    }
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.error('Sign out error:', err);
    } finally {
      requestIdRef.current += 1;
      currentLoadedUserIdRef.current = null;
      inFlightUserIdRef.current = null;
      setSession(null);
      setUser(null);
      setRole(null);
      setProfile(null);
      setRoleLoadError(false);
      setLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        role,
        profile,
        loading,
        roleLoadError,
        signOut,
        refreshProfile,
        retryAuthData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
