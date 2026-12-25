import { useCallback, useEffect, useState } from "react";
import { api } from "../services/api";
import { refreshSocketAuthConnection } from "../services/room.service";
import { AuthContext } from "./useAuth";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadSession() {
      try {
        const response = await api.get("/auth/me");
        if (active) {
          setUser(response.data?.data?.user || null);
        }
      } catch {
        if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadSession();

    return () => {
      active = false;
    };
  }, []);

  const register = useCallback(async ({ name, email, password }) => {
    const response = await api.post("/auth/register", { name, email, password });
    const nextUser = response.data?.data?.user || null;
    refreshSocketAuthConnection();
    setUser(nextUser);
    return nextUser;
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const response = await api.post("/auth/login", { email, password });
    const nextUser = response.data?.data?.user || null;
    refreshSocketAuthConnection();
    setUser(nextUser);
    return nextUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      refreshSocketAuthConnection();
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        register,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
