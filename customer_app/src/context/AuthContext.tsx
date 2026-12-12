import { supabase } from "@/lib/supabase";
import { api } from "@/services/api";
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

export type User = {
  id: string;
  email: string;
  name: string;
  username?: string;
  role: "customer" | "vendor" | "admin" | "rider";
  avatar?: string;
  lastZone?: string;
};

type AuthResult = {
  ok: boolean;
  message?: string;
};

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

function mapUser(supaUser: any): User {
  const metadata = supaUser?.user_metadata ?? {};

  const validRoles = ["customer", "vendor", "admin", "rider"];

  const metadataRole = validRoles.includes(metadata.role)
    ? metadata.role
    : "customer";

  return {
    id: supaUser.id,
    email: supaUser.email ?? "",
    name:
      metadata.full_name ||
      metadata.name ||
      supaUser.email?.split("@")[0] ||
      "User",
    username: metadata.username ?? "",
    role: metadataRole,
    avatar: metadata.avatar_url ?? undefined,
    lastZone: metadata.default_zone_id ?? undefined,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);

  const mountedRef = useRef(true);
  const currentUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;

    let restoreFinished = false;

    const finishRestoration = () => {
      if (!restoreFinished && mountedRef.current) {
        restoreFinished = true;
        setIsRestoring(false);
      }
    };

    // Listen for Supabase login, logout and automatic token refresh.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return;

      if (session) {
        currentUserIdRef.current = session.user.id;
        setToken(session.access_token);

        // Immediately provide a fallback user if none exists.
        if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
          setUser((current) => current ?? mapUser(session.user));
        }
      } else {
        currentUserIdRef.current = null;
        setUser(null);
        setToken(null);
      }
    });

    async function restoreSession() {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (error) {
          throw error;
        }

        if (!mountedRef.current) return;

        if (!session) {
          currentUserIdRef.current = null;
          setUser(null);
          setToken(null);
          return;
        }

        // Restore the saved session immediately.
        currentUserIdRef.current = session.user.id;
        setToken(session.access_token);
        setUser(mapUser(session.user));

        // Do not make the user wait for the backend profile request.
        finishRestoration();

        // Load the authoritative backend profile in the background.
        try {
          const response = await api.getMyProfile(session.access_token);

          if (
            mountedRef.current &&
            currentUserIdRef.current === session.user.id &&
            response.success &&
            response.data?.user
          ) {
            setUser(response.data.user);
          } else if (
            mountedRef.current &&
            currentUserIdRef.current === session.user.id &&
            !response.success
          ) {
            console.warn(
              "Could not refresh the backend profile:",
              response.message,
            );
          }
        } catch (error) {
          console.warn("Background profile refresh failed:", error);
        }
      } catch (error) {
        console.error("Session restoration failed:", error);
      } finally {
        finishRestoration();
      }
    }

    restoreSession();

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, []);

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

      if (!data.session || !data.user) {
        throw new Error("Login did not return a valid session.");
      }

      currentUserIdRef.current = data.user.id;
      setToken(data.session.access_token);
      setUser(mapUser(data.user));

      const response = await api.getMyProfile(data.session.access_token);

      if (response.success && response.data?.user) {
        setUser(response.data.user);
      } else {
        // Do not destroy a valid Supabase session because the
        // backend profile endpoint is temporarily unavailable.
        console.warn(
          "Login succeeded, but the backend profile could not be loaded:",
          response.message,
        );
      }

      return { ok: true };
    } catch (error: any) {
      return {
        ok: false,
        message: error?.message || "Login failed.",
      };
    }
  };

  const googleLogin = async (idToken: string): Promise<AuthResult> => {
    try {
      const { data, error } = await supabase.auth.signInWithIdToken({
        provider: "google",
        token: idToken,
      });

      if (error) throw error;

      if (!data.session || !data.user) {
        throw new Error("Google sign-in did not return a valid session.");
      }

      currentUserIdRef.current = data.user.id;
      setToken(data.session.access_token);
      setUser(mapUser(data.user));

      const response = await api.getMyProfile(data.session.access_token);

      if (response.success && response.data?.user) {
        setUser(response.data.user);
      } else {
        console.warn(
          "Google login succeeded, but the backend profile could not be loaded:",
          response.message,
        );
      }

      return { ok: true };
    } catch (error: any) {
      return {
        ok: false,
        message: error?.message || "Google sign-in failed.",
      };
    }
  };

  const register = async (data: any): Promise<AuthResult> => {
    try {
      return {
        ok: false,
        message: "Please use Supabase Sign Up.",
      };
    } catch (error: any) {
      return {
        ok: false,
        message: error?.message || "Registration failed.",
      };
    }
  };

  const logout = async (): Promise<void> => {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.error("Sign-out failed:", error);
    } finally {
      currentUserIdRef.current = null;
      setUser(null);
      setToken(null);
    }
  };

  const updateUser = (updates: Partial<User>) => {
    setUser((current) => (current ? { ...current, ...updates } : null));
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
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
