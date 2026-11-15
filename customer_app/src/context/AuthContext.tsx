import { supabase } from "@/lib/supabase";
import { api } from "@/services/api";
import React, { createContext, useContext, useEffect, useState } from "react";

// 1. Define the exact User shape your UI expects
export type User = {
  id: string;
  email: string;
  name: string;
  username?: string;
  role: "customer" | "vendor" | "admin" | "rider";
  avatar?: string;
  lastZone?: string;
};

type AuthResult = { ok: boolean; message?: string };

type AuthContextType = {
  user: User | null;
  token: string | null;
  isRestoring: boolean;
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (data: any) => Promise<AuthResult>;
  googleLogin: (idToken: string) => Promise<AuthResult>;
  logout: () => Promise<void>;
  updateUser: (updates: Partial<User>) => void;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);

  // Restore session on app launch
  useEffect(() => {
    let mounted = true;

    async function restore() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session && mounted) {
          setToken(session.access_token);
          // Fetch the full profile from NestJS backend to get the exact role/status
          try {
            const res = await api.getMyProfile(session.access_token);
            if (res.success && res.data?.user) {
              setUser(res.data.user);
            } else {
              // If backend rejects (e.g. suspended, unverified), force logout
              throw new Error(res.message || "Session invalid");
            }
          } catch (err) {
            console.log("Session restore failed via backend:", err);
            await supabase.auth.signOut();
            setUser(null);
            setToken(null);
          }
        }
      } catch (err) {
        console.error("Supabase session restore failed", err);
      } finally {
        if (mounted) setIsRestoring(false);
      }
    }

    restore();

    // Listen for auth changes (token refresh, logout, etc)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session) {
        setToken(session.access_token);
        // We don't re-fetch profile here to avoid loops, but we update the token
      } else {
        setUser(null);
        setToken(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // 1. Email/Password Login
  const login = async (
    email: string,
    password: string,
  ): Promise<AuthResult> => {
    try {
      // Step A: Authenticate with Supabase
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;

      setToken(data.session.access_token);

      // Step B: Fetch profile from NestJS backend (checks if verified/suspended)
      const res = await api.getMyProfile(data.session.access_token);

      if (res.success && res.data?.user) {
        setUser(res.data.user);
        return { ok: true };
      } else {
        // Backend rejected (e.g., email not verified)
        await supabase.auth.signOut();
        setToken(null);
        return {
          ok: false,
          message: res.message || "Login failed: Account restricted.",
        };
      }
    } catch (err: any) {
      return { ok: false, message: err.message || "Login failed" };
    }
  };

  // 2. Google Login
  const googleLogin = async (idToken: string): Promise<AuthResult> => {
    try {
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: "google",
        token: idToken,
      });
      if (error) throw error;

      setToken(data.session.access_token);

      const res = await api.getMyProfile(data.session.access_token);
      if (res.success && res.data?.user) {
        setUser(res.data.user);
        return { ok: true };
      } else {
        await supabase.auth.signOut();
        setToken(null);
        return {
          ok: false,
          message: res.message || "Google sign-in failed: Account restricted.",
        };
      }
    } catch (err: any) {
      return { ok: false, message: err.message || "Google sign-in failed" };
    }
  };

  // 3. Register (Placeholder - Handled in SignupScreen)
  const register = async (data: any): Promise<AuthResult> => {
    return { ok: false, message: "Please use Supabase Sign Up." };
  };

  // 4. Logout
  const logout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.log("Signout error:", e);
    } finally {
      setUser(null);
      setToken(null);
    }
  };

  const updateUser = (updates: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...updates } : null));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isRestoring,
        login,
        register,
        googleLogin,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
