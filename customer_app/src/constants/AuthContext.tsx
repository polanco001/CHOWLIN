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

  // Helper to map Supabase user to your UI's User type
  const mapUser = (supaUser: any): User => ({
    id: supaUser.id,
    email: supaUser.email || "",
    name:
      supaUser.user_metadata?.full_name ||
      supaUser.email?.split("@")[0] ||
      "User",
    username: supaUser.user_metadata?.username || "",
    role: (supaUser.role as any) || "customer",
    avatar: supaUser.user_metadata?.avatar_url,
  });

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
          // Fetch the full profile from your NestJS backend to get the exact role
          try {
            const res = await api.getMyProfile(session.access_token);
            if (res.success && res.data?.user) {
              setUser(res.data.user);
            } else {
              setUser(mapUser(session.user));
            }
          } catch {
            setUser(mapUser(session.user));
          }
        }
      } catch (err) {
        console.error("Session restore failed", err);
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
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;

      setToken(data.session.access_token);

      // Fetch profile from NestJS backend to get custom fields (role, zone, etc)
      const res = await api.getMyProfile(data.session.access_token);
      if (res.success && res.data?.user) {
        setUser(res.data.user);
      } else {
        setUser(mapUser(data.user));
      }

      return { ok: true };
    } catch (err: any) {
      return { ok: false, message: err.message || "Login failed" };
    }
  };

  // 2. Google Login (Using the id_token from your UI)
  const googleLogin = async (idToken: string): Promise<AuthResult> => {
    try {
      // Supabase securely verifies the Google ID Token
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: "google",
        token: idToken,
      });
      if (error) throw error;

      setToken(data.session.access_token);

      const res = await api.getMyProfile(data.session.access_token);
      if (res.success && res.data?.user) {
        setUser(res.data.user);
      } else {
        setUser(mapUser(data.user));
      }

      return { ok: true };
    } catch (err: any) {
      return { ok: false, message: err.message || "Google sign-in failed" };
    }
  };

  // 3. Register (called after OTP is verified)
  const register = async (data: any): Promise<AuthResult> => {
    try {
      // Because we use OTP, the account creation happens on your NestJS backend
      // after the email is verified.
      const res = await api.register(data);

      if (!res.success) {
        throw new Error(res.message || "Registration failed");
      }

      // After registering, log them in immediately
      return await login(data.email, data.password);
    } catch (err: any) {
      return { ok: false, message: err.message || "Registration failed" };
    }
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setToken(null);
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
