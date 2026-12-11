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

const DEMO_ADMIN_TOKEN = "demo-admin-token";
const DEMO_ADMIN_USER = {
  id: 1,
  username: "admin",
  fullName: "Demo Admin",
  email: "admin@demo.local",
  role: "admin",
  demo: true,
};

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

function isDemoModeActive() {
  if (import.meta.env.VITE_DEMO_MODE === "true") return true;
  if (
    typeof window !== "undefined" &&
    (window.electronAPI?.electronVersion === "demo-web" ||
      window.electronAPI?.isDemo === true)
  ) {
    return true;
  }
  return false;
}

export function AuthProvider({ children }) {
  const demoActive = isDemoModeActive();

  const [serverUrl, setServerUrl] = useState(() => getStoredApiBaseUrl());
  const [token, setToken] = useState(() => {
    if (demoActive) return DEMO_ADMIN_TOKEN;
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  });
  const [user, setUser] = useState(() => {
    if (demoActive) return DEMO_ADMIN_USER;
    return readStoredUser();
  });
  const [authLoading, setAuthLoading] = useState(false);

  useEffect(() => {
    if (demoActive) {
      setToken(DEMO_ADMIN_TOKEN);
      setUser(DEMO_ADMIN_USER);
    }
  }, [demoActive]);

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
    if (demoActive) {
      setToken(DEMO_ADMIN_TOKEN);
      setUser(DEMO_ADMIN_USER);
      return;
    }
    setToken("");
    setUser(null);
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      // ignore storage errors
    }
  }, [demoActive]);

  const updateServerUrl = useCallback(
    (nextUrl) => {
      const cleanUrl = normalizeBaseUrl(nextUrl);
      const changed = cleanUrl !== serverUrl;
      setServerUrl(cleanUrl);
      try {
        localStorage.setItem(SERVER_URL_KEY, cleanUrl);
      } catch {
        // ignore storage errors
      }
      if (!demoActive && changed) {
        logout();
      }
    },
    [demoActive, logout, serverUrl]
  );

  const login = useCallback(
    async (identifier, password) => {
      if (demoActive) {
        saveSession(DEMO_ADMIN_TOKEN, DEMO_ADMIN_USER);
        return DEMO_ADMIN_USER;
      }

      setAuthLoading(true);
      try {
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
    [demoActive, saveSession, serverUrl]
  );

  useEffect(() => {
    if (demoActive) return;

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
  }, [demoActive, logout]);

  const isAuthenticated = demoActive ? true : Boolean(token && user);
  const role = demoActive ? "admin" : user?.role || null;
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