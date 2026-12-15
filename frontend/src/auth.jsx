import { createContext, useContext, useEffect, useState } from "react";
import { api, getCachedUser, getToken, setCachedUser, setToken } from "./api";

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const hasToken = !!getToken();
  const initialUser = hasToken ? getCachedUser() : null;
  const [user, setUserState] = useState(initialUser);
  const [loading, setLoading] = useState(hasToken && !initialUser);

  const setUser = (next) => {
    const resolved = typeof next === "function" ? next(user) : next;
    setCachedUser(resolved);
    setUserState(resolved);
  };

  useEffect(() => {
    if (!getToken()) {
      setCachedUser(null);
      setLoading(false);
      return;
    }
    api("/me")
      .then((u) => {
        setCachedUser(u);
        setUserState(u);
      })
      .catch((err) => {
        if (err?.status === 401 || !getCachedUser()) {
          setToken(null);
          setCachedUser(null);
          setUserState(null);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (identifier, password) => {
    const data = await api("/login", { method: "POST", body: { identifier, password } });
    setToken(data.token);
    setCachedUser(data.user);
    setUserState(data.user);
  };

  const logout = () => {
    setToken(null);
    setCachedUser(null);
    setUserState(null);
  };

  return (
    <AuthCtx.Provider value={{ user, setUser, loading, login, logout }}>
      {children}
    </AuthCtx.Provider>
  );
}
