import { useEffect, useState } from "react";
import {
  Store,
  Lock,
  User,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  ArrowLeft,
  CheckCircle2,
  Server,
  Wifi,
} from "lucide-react";
import { toast } from "react-toastify";
import { useAuth, getStoredApiBaseUrl } from "../context/AuthContext.jsx";

export default function Login() {
  const { login, authLoading, serverUrl, updateServerUrl } = useAuth();

  // "login" | "forgot"
  const [mode, setMode] = useState("login");

  // Server connection panel state (for multi-PC LAN / server IP setup)
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverInput, setServerInput] = useState(
    () => serverUrl || getStoredApiBaseUrl()
  );
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState(null);

  // Login form state
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Forgot / OTP / Reset state: "request" | "verify" | "reset"
  const [forgotStep, setForgotStep] = useState("request");
  const [recoveryIdentifier, setRecoveryIdentifier] = useState("");
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isDemoAvailable =
    typeof window !== "undefined" && Boolean(window.electronAPI);

  useEffect(() => {
    if (serverUrl) {
      setServerInput(serverUrl);
    }
  }, [serverUrl]);

  const activeBaseUrl = String(serverUrl || getStoredApiBaseUrl()).replace(
    /\/+$/,
    ""
  );

  const handleSaveServerUrl = () => {
    const clean = serverInput.trim().replace(/\/+$/, "");
    if (!clean) {
      toast.error("Server URL/IP daalein (e.g. http://192.168.1.50:5000).");
      return;
    }
    setServerInput(clean);
    updateServerUrl(clean);
    setConnectionStatus(null);
    toast.success(`Server set to ${clean}`);
  };

  const handleTestConnection = async () => {
    const targetUrl = (serverInput.trim() || activeBaseUrl).replace(/\/+$/, "");
    if (!targetUrl) {
      toast.error("Server URL/IP daalein.");
      return;
    }

    setTestingConnection(true);
    setConnectionStatus(null);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
      const res = await fetch(`${targetUrl}/api/health`, {
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.success) {
        throw new Error(data?.message || `Health check failed (${res.status})`);
      }

      const dbLabel = data.database ? ` (${data.database})` : "";
      setConnectionStatus({
        ok: true,
        text: `Connected${dbLabel}`,
      });
      toast.success(`Server connected${dbLabel}`);
    } catch (err) {
      const msg =
        err?.name === "AbortError"
          ? "Connection timeout (5s)"
          : err?.message || "Server unreachable";
      setConnectionStatus({ ok: false, text: msg });
      toast.error(msg);
    } finally {
      clearTimeout(timeoutId);
      setTestingConnection(false);
    }
  };

  const fillDemoCredentials = (demoUser, demoPass) => {
    setIdentifier(demoUser);
    setPassword(demoPass);
  };

  const openForgotFlow = () => {
    setMode("forgot");
    setForgotStep("request");
    setRecoveryIdentifier(identifier.trim());
    setOtp("");
    setResetToken("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const backToLogin = () => {
    setMode("login");
    setForgotStep("request");
    setOtp("");
    setResetToken("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      toast.error("Username/Email aur Password dono daalein.");
      return;
    }

    try {
      const loggedInUser = await login(identifier.trim(), password);
      toast.success(
        loggedInUser?.demo
          ? `Demo Mode: Welcome, ${loggedInUser.fullName}!`
          : `Welcome, ${loggedInUser.fullName || loggedInUser.username}!`
      );
    } catch (err) {
      toast.error(err.message || "Login failed.");
    }
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    if (!recoveryIdentifier.trim()) {
      toast.error("Apna registered Gmail ya Username daalein.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${activeBaseUrl}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: recoveryIdentifier.trim() }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || "OTP bhejne mein masla aaya.");
      }

      toast.success(data.message || "6-digit OTP email par bhej diya gaya hai.");
      setForgotStep("verify");
    } catch (err) {
      toast.error(err.message || "OTP send nahi ho saka.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const cleanOtp = otp.trim();
    if (cleanOtp.length !== 6) {
      toast.error("6-digit OTP code mukammal daalein.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${activeBaseUrl}/api/auth/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: recoveryIdentifier.trim(),
          otp: cleanOtp,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success || !data.resetToken) {
        throw new Error(data.message || "OTP verify nahi ho saka.");
      }

      setResetToken(data.resetToken);
      toast.success("OTP verify ho gaya! Ab naya password set karein.");
      setForgotStep("reset");
    } catch (err) {
      toast.error(err.message || "Invalid OTP.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Naya password kam az kam 8 characters ka hona chahiye.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Password aur Confirm Password match nahi kar rahe.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${activeBaseUrl}/api/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resetToken,
          newPassword,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.message || "Password reset nahi ho saka.");
      }

      toast.success("Password update ho gaya! Ab naye password se login karein.");
      setIdentifier(recoveryIdentifier.trim());
      setPassword("");
      backToLogin();
    } catch (err) {
      toast.error(err.message || "Reset failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#f8fafc] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-neutral-200 rounded-2xl shadow-sm p-6 sm:p-8">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-neutral-900 text-white flex items-center justify-center shrink-0">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-neutral-900">
                Shop Management System
              </h1>
              <p className="text-xs text-neutral-500">
                {mode === "login"
                  ? "Apne account se sign in karein"
                  : "OTP verification ke zariye password reset karein"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowServerConfig((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-600 hover:text-neutral-900 bg-neutral-100 hover:bg-neutral-200 px-2.5 py-1.5 rounded-lg transition cursor-pointer shrink-0"
            title="Shop Server IP / URL Settings"
          >
            <Server className="w-3.5 h-3.5" />
            Server
          </button>
        </div>

        {/* Collapsible Server IP / URL Bar */}
        {showServerConfig && (
          <div className="mb-5 p-3.5 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-neutral-600">
              <span>Shop Server / LAN URL</span>
              <span className="font-mono text-[10px] text-neutral-400 truncate max-w-[180px]">
                {activeBaseUrl}
              </span>
            </div>

            <input
              type="text"
              value={serverInput}
              onChange={(e) => setServerInput(e.target.value)}
              placeholder="http://192.168.1.50:5000"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-neutral-300 rounded-lg focus:outline-none focus:border-neutral-900"
            />

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testingConnection}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-700 disabled:opacity-50 cursor-pointer"
              >
                <Wifi className="w-3 h-3" />
                {testingConnection ? "Testing..." : "Test"}
              </button>

              <button
                type="button"
                onClick={handleSaveServerUrl}
                className="px-3 py-1.5 text-[11px] font-medium rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white cursor-pointer"
              >
                Save Server
              </button>
            </div>

            {connectionStatus && (
              <p
                className={`text-[11px] font-medium ${
                  connectionStatus.ok ? "text-emerald-700" : "text-rose-600"
                }`}
              >
                {connectionStatus.text}
              </p>
            )}
          </div>
        )}

        {/* LOGIN FORM */}
        {mode === "login" && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                Username ya Email
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. admin ya staff1"
                  autoComplete="username"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-neutral-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full pl-9 pr-10 py-2.5 text-sm border border-neutral-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-neutral-400 hover:text-neutral-700 absolute right-3 top-1/2 -translate-y-1/2"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {isDemoAvailable && (
              <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-200 space-y-2">
                <p className="text-[11px] text-neutral-600">
                  Offline / Sample link ke liye koi bhi username aur password daal kar Sign In karein (ya quick fill use karein):
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => fillDemoCredentials("admin", "demo1234")}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-lg bg-white border border-neutral-300 hover:bg-neutral-100 text-neutral-800 cursor-pointer"
                  >
                    Demo Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => fillDemoCredentials("staff1", "demo1234")}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-lg bg-white border border-neutral-300 hover:bg-neutral-100 text-neutral-800 cursor-pointer"
                  >
                    Demo Staff
                  </button>
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={openForgotFlow}
                className="text-xs font-medium text-neutral-700 hover:text-neutral-950 underline underline-offset-2"
              >
                Forgot Password?
              </button>
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-60 text-white text-sm font-medium transition cursor-pointer"
            >
              {authLoading ? "Signing in..." : "Sign In"}
            </button>
          </form>
        )}

        {/* FORGOT PASSWORD FLOW */}
        {mode === "forgot" && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={backToLogin}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Login
            </button>

            {/* Step 1: Send OTP */}
            {forgotStep === "request" && (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Registered Gmail ya Username
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={recoveryIdentifier}
                      onChange={(e) => setRecoveryIdentifier(e.target.value)}
                      placeholder="owner@gmail.com ya admin"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-neutral-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-900"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-60 text-white text-sm font-medium transition cursor-pointer"
                >
                  {submitting ? "Sending OTP..." : "Send 6-Digit OTP"}
                </button>
              </form>
            )}

            {/* Step 2: Verify OTP */}
            {forgotStep === "verify" && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <p className="text-xs text-neutral-600 bg-neutral-50 border border-neutral-200 rounded-xl p-3">
                  OTP bheja gaya hai <strong>{recoveryIdentifier}</strong> se jura
                  Gmail account par (10 minutes tak valid).
                </p>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    6-Digit OTP Code
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                      placeholder="123456"
                      className="w-full pl-9 pr-3 py-2.5 text-sm tracking-[0.35em] font-semibold border border-neutral-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-900"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => setForgotStep("request")}
                    className="text-neutral-500 hover:text-neutral-800"
                  >
                    Email/Username badlein
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSendOtp}
                    className="font-medium text-neutral-800 hover:underline disabled:opacity-50"
                  >
                    Resend OTP
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-60 text-white text-sm font-medium transition cursor-pointer"
                >
                  {submitting ? "Verifying..." : "Verify OTP"}
                </button>
              </form>
            )}

            {/* Step 3: Reset Password */}
            {forgotStep === "reset" && (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>OTP verify ho chuka hai. Naya password set karein.</span>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Naya Password (min 8 chars)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showNewPassword ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="w-full pl-9 pr-10 py-2.5 text-sm border border-neutral-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      className="text-neutral-400 hover:text-neutral-700 absolute right-3 top-1/2 -translate-y-1/2"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                    Confirm Naya Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showNewPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Dobara password likhein"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-neutral-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-neutral-900/10 focus:border-neutral-900"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-60 text-white text-sm font-medium transition cursor-pointer"
                >
                  {submitting ? "Updating Password..." : "Reset Password"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}