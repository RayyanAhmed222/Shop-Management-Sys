import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";

const AuthContext = createContext(null);

const TOKEN_KEY = "shop_auth_token";
const USER_KEY = "shop_auth_user";
const SERVER_URL_KEY = "shop_api_base_url";

const DEFAULT_API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:5000";

export function normalizeBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim().replace(/\/+$/, "");
  return trimmed || DEFAULT_API_BASE_URL;
}

export function getStoredApiBaseUrl() {
  try {
    return normalizeBaseUrl(localStorage.getItem(SERVER_URL_KEY));
  } catch {
    return DEFAULT_API_BASE_URL;
  }
}

function readStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function isDemoEnvironment() {
  if (typeof window === "undefined" || !window.electronAPI) return false;
  if (window.electronAPI.electronVersion === "demo-web") return true;
  try {
    const cfg = await window.electronAPI.dbConfig?.get?.();
    if (cfg?.mode === "demo") return true;
  } catch {
    // ignore
  }
  return false;
}

async function resolveDemoUser(identifier) {
  const cleanId = String(identifier || "").trim().toLowerCase();
  const isStaff =
    cleanId.includes("staff") ||
    cleanId.includes("user") ||
    cleanId.includes("cashier");

  let shopTitle = "Shop Management System (Live Demo)";
  try {
    if (typeof window !== "undefined" && window.electronAPI?.appName) {
      shopTitle = window.electronAPI.appName;
    }
  } catch {
    // ignore
  }

  return {
    id: isStaff ? 2 : 1,
    username: isStaff ? "staff1" : "admin",
    fullName: isStaff ? "Demo Staff" : "Demo Admin",
    email: isStaff ? "staff@demo.local" : "admin@demo.local",
    role: isStaff ? "user" : "admin",
    demo: true,
    shopName: shopTitle,
  };
}

export function AuthProvider({ children }) {
  const [serverUrl, setServerUrl] = useState(() => getStoredApiBaseUrl());
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  });
  const [user, setUser] = useState(() => readStoredUser());
  const [authLoading, setAuthLoading] = useState(false);

  const saveSession = useCallback((newToken, newUser) => {
    const cleanToken = String(newToken || "");
    setToken(cleanToken);
    setUser(newUser || null);
    try {
      if (cleanToken) {
        localStorage.setItem(TOKEN_KEY, cleanToken);
      } else {
        localStorage.removeItem(TOKEN_KEY);
      }
      if (newUser) {
        localStorage.setItem(USER_KEY, JSON.stringify(newUser));
      } else {
        localStorage.removeItem(USER_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const logout = useCallback(() => {
    setToken("");
    setUser(null);
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateServerUrl = useCallback(
    (nextUrl) => {
      const cleanUrl = normalizeBaseUrl(nextUrl);
      setServerUrl(cleanUrl);
      try {
        localStorage.setItem(SERVER_URL_KEY, cleanUrl);
      } catch {
        // ignore storage errors
      }
      logout();
    },
    [logout]
  );

  const login = useCallback(
    async (identifier, password) => {
      setAuthLoading(true);
      try {
        const demoMode = await isDemoEnvironment();
        if (demoMode) {
          const demoUser = await resolveDemoUser(identifier);
          saveSession("demo-local-token", demoUser);
          return demoUser;
        }

        const baseUrl = normalizeBaseUrl(serverUrl);
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier, password }),
        });

        const rawText = await res.text();
        let data = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          throw new Error(
            `Server se invalid response mila (HTTP ${res.status}).`
          );
        }

        if (!res.ok || !data.success || !data.token || !data.user) {
          throw new Error(
            data.message || "Invalid username/email or password."
          );
        }

        saveSession(data.token, data.user);
        return data.user;
      } finally {
        setAuthLoading(false);
      }
    },
    [saveSession, serverUrl]
  );

  useEffect(() => {
    function handleUnauthorized() {
      logout();
    }

    function handleStorageChange(e) {
      if (e.key === SERVER_URL_KEY) {
        setServerUrl(normalizeBaseUrl(e.newValue));
      } else if (e.key === TOKEN_KEY) {
        setToken(e.newValue || "");
      } else if (e.key === USER_KEY) {
        setUser(e.newValue ? readStoredUser() : null);
      }
    }

    window.addEventListener("shop:unauthorized", handleUnauthorized);
    window.addEventListener("storage", handleStorageChange);
    return () => {
      window.removeEventListener("shop:unauthorized", handleUnauthorized);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [logout]);

  const isAuthenticated = Boolean(token && user);
  const role = user?.role || null;
  const isAdmin = role === "admin";

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        role,
        isAdmin,
        isAuthenticated,
        authLoading,
        serverUrl,
        updateServerUrl,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}