import { useState, useEffect, useCallback } from "react";
import {
  UserPlus,
  Users as UsersIcon,
  ShieldCheck,
  UserCheck,
  UserX,
  KeyRound,
  Trash2,
  RefreshCw,
  X,
} from "lucide-react";
import { toast } from "react-toastify";
import { useAuth, getStoredApiBaseUrl } from "../context/AuthContext.jsx";

const normalizeDemoUser = (raw, idx) => {
  const id = raw?.Id ?? raw?.id ?? raw?.userId ?? `demo-user-${idx + 1}`;
  const fullName =
    raw?.FullName ?? raw?.fullName ?? raw?.name ?? raw?.Name ?? "Staff Member";
  const username =
    raw?.Username ??
    raw?.username ??
    String(fullName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_");
  const email = raw?.Email ?? raw?.email ?? `${username}@demo.local`;
  const role = String(raw?.Role ?? raw?.role ?? "user").toLowerCase();
  const isActive =
    typeof raw?.IsActive === "boolean"
      ? raw.IsActive
      : typeof raw?.isActive === "boolean"
      ? raw.isActive
      : String(raw?.status ?? "active").toLowerCase() !== "inactive";

  return {
    ...raw,
    Id: id,
    FullName: fullName,
    Username: username,
    Email: email,
    Role: role,
    IsActive: isActive,
  };
};

export default function Users() {
  const { token, user: currentUser, logout, serverUrl } = useAuth();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creating, setCreating] = useState(false);

  // Create user form state
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("user");

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState("");
  const [resettingPass, setResettingPass] = useState(false);

  const isDemoMode =
    Boolean(currentUser?.demo) ||
    (typeof window !== "undefined" &&
      window.electronAPI?.electronVersion === "demo-web");

  const activeBaseUrl = String(serverUrl || getStoredApiBaseUrl()).replace(
    /\/+$/,
    ""
  );

  const authHeaders = useCallback(
    () => ({
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }),
    [token]
  );

  const apiFetch = useCallback(
    async (path, options = {}) => {
      if (!token && !isDemoMode) {
        throw new Error("Pehle login karein.");
      }
      if (!activeBaseUrl) {
        throw new Error("Server URL set nahi hai.");
      }

      const res = await fetch(`${activeBaseUrl}${path}`, {
        ...options,
        headers: {
          ...authHeaders(),
          ...(options.headers || {}),
        },
      });

      if (res.status === 401 && !isDemoMode) {
        logout();
        throw new Error("Session expire ho gaya, dobara login karein.");
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        throw new Error(data?.message || "Users API request fail ho gayi.");
      }

      return data;
    },
    [activeBaseUrl, authHeaders, isDemoMode, logout, token]
  );

  const fetchUsers = useCallback(async () => {
    if (!token && !isDemoMode) return;
    setLoading(true);
    try {
      const api = typeof window !== "undefined" ? window.electronAPI : null;

      if (isDemoMode && api?.users?.getAll) {
        const rawList = await api.users.getAll().catch(() => []);
        const list = Array.isArray(rawList?.users)
          ? rawList.users
          : Array.isArray(rawList?.data)
          ? rawList.data
          : Array.isArray(rawList)
          ? rawList
          : [];
        setUsers(list.map(normalizeDemoUser));
        return;
      }

      const data = await apiFetch("/api/users");
      const list = Array.isArray(data?.users)
        ? data.users
        : Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data)
        ? data
        : [];
      setUsers(list);
    } catch (err) {
      if (!String(err?.message || "").includes("Session expire")) {
        toast.error(err.message || "Error loading users.");
      }
    } finally {
      setLoading(false);
    }
  }, [apiFetch, isDemoMode, token]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!fullName.trim() || !username.trim() || !email.trim() || !password) {
      toast.error("Tamam fields fill karein.");
      return;
    }

    const payload = {
      fullName: fullName.trim(),
      username: username.trim(),
      email: email.trim(),
      password,
      role,
    };

    setCreating(true);
    try {
      const api = typeof window !== "undefined" ? window.electronAPI : null;
      let message = "Naya user ban gaya!";

      if (isDemoMode && api?.users) {
        const createFn = api.users.create ?? api.users.add;
        if (!createFn) {
          throw new Error("Demo user create method available nahi hai.");
        }
        const res = await createFn(payload);
        if (res?.message) message = res.message;
      } else {
        const data = await apiFetch("/api/users", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        if (data?.message) message = data.message;
      }

      toast.success(message);
      setFullName("");
      setUsername("");
      setEmail("");
      setPassword("");
      setRole("user");
      setShowCreateForm(false);
      await fetchUsers();
    } catch (err) {
      toast.error(err.message || "Create user failed.");
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (targetUser) => {
    const nextActive = !targetUser.IsActive;
    try {
      const api = typeof window !== "undefined" ? window.electronAPI : null;
      let message = "Status update ho gaya.";

      if (isDemoMode && api?.users) {
        const statusFn =
          api.users.updateStatus ??
          api.users.setStatus ??
          api.users.toggleStatus;
        if (!statusFn) {
          throw new Error("Demo status update method available nahi hai.");
        }
        const res = await statusFn(targetUser.Id, nextActive);
        if (res?.message) message = res.message;
      } else {
        const data = await apiFetch(`/api/users/${targetUser.Id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ isActive: nextActive }),
        });
        if (data?.message) message = data.message;
      }

      toast.success(message);
      await fetchUsers();
    } catch (err) {
      toast.error(err.message || "Status update failed.");
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget || newPassword.length < 8) {
      toast.error("Naya password kam az kam 8 characters ka ho.");
      return;
    }

    setResettingPass(true);
    try {
      const api = typeof window !== "undefined" ? window.electronAPI : null;
      let message = "Password reset ho gaya.";

      if (isDemoMode && api?.users) {
        const resetFn = api.users.resetPassword ?? api.users.updatePassword;
        if (!resetFn) {
          throw new Error("Demo password reset method available nahi hai.");
        }
        const res = await resetFn(resetTarget.Id, newPassword);
        if (res?.message) message = res.message;
      } else {
        const data = await apiFetch(`/api/users/${resetTarget.Id}/password`, {
          method: "PATCH",
          body: JSON.stringify({ newPassword }),
        });
        if (data?.message) message = data.message;
      }

      toast.success(message);
      setResetTarget(null);
      setNewPassword("");
    } catch (err) {
      toast.error(err.message || "Password reset failed.");
    } finally {
      setResettingPass(false);
    }
  };

  const handleDeleteUser = async (targetUser) => {
    const confirmed = window.confirm(
      `Kya aap waqai "${targetUser.FullName}" (@${targetUser.Username}) ko delete karna chahte hain?`
    );
    if (!confirmed) return;

    try {
      const api = typeof window !== "undefined" ? window.electronAPI : null;
      let message = "User delete ho gaya.";

      if (isDemoMode && api?.users?.delete) {
        const res = await api.users.delete(targetUser.Id);
        if (res?.message) message = res.message;
      } else {
        const data = await apiFetch(`/api/users/${targetUser.Id}`, {
          method: "DELETE",
        });
        if (data?.message) message = data.message;
      }

      toast.success(message);
      await fetchUsers();
    } catch (err) {
      toast.error(err.message || "Delete failed.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-neutral-900 text-white flex items-center justify-center">
            <UsersIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-black text-neutral-900 tracking-tight">
              Staff & Users Management
            </h1>
            <p className="text-xs text-neutral-500">
              Naya staff account banayein, access active/inactive karein ya password reset karein
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchUsers}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-bold text-neutral-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            {showCreateForm ? "Close Form" : "Add New User"}
          </button>
        </div>
      </div>

      {/* Create User Form Card */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateUser}
          className="bg-white border border-neutral-200 rounded-2xl p-5 shadow-2xs space-y-4"
        >
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
            <h2 className="text-sm font-black text-neutral-900">
              Create New Staff / User Account
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-neutral-400 hover:text-neutral-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Bilal Ahmed"
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-xl focus:outline-none focus:border-neutral-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. staff3"
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-xl focus:outline-none focus:border-neutral-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Email (Gmail)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff3@gmail.com"
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-xl focus:outline-none focus:border-neutral-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Password (min 8 chars)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-xl focus:outline-none focus:border-neutral-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-xl bg-white focus:outline-none focus:border-neutral-900"
              >
                <option value="user">Staff (POS & History Only)</option>
                <option value="admin">Admin (Full Access)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-bold text-neutral-600 hover:bg-neutral-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-5 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {creating ? "Creating..." : "Create Account"}
            </button>
          </div>
        </form>
      )}

      {/* Users Table */}
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50/70 text-[11px] font-black uppercase tracking-wider text-neutral-500">
                <th className="py-3.5 px-4">User</th>
                <th className="py-3.5 px-4">Email</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 text-sm">
              {loading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-xs text-neutral-500"
                  >
                    Loading users...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-8 text-center text-xs text-neutral-500"
                  >
                    Koi user nahi mila.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf =
                    currentUser?.id != null &&
                    String(currentUser.id) === String(u.Id);
                  return (
                    <tr key={u.Id} className="hover:bg-neutral-50/60">
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-neutral-900">
                          {u.FullName}
                        </p>
                        <p className="text-xs text-neutral-500">
                          @{u.Username}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-neutral-700">
                        {u.Email}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase ${
                            u.Role === "admin"
                              ? "bg-neutral-900 text-white"
                              : "bg-neutral-100 text-neutral-700"
                          }`}
                        >
                          {u.Role === "admin" && (
                            <ShieldCheck className="w-3 h-3" />
                          )}
                          {u.Role === "admin" ? "Admin" : "Staff"}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        {u.IsActive ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <UserCheck className="w-3 h-3" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                            <UserX className="w-3 h-3" />
                            Inactive
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setNewPassword("");
                            }}
                            title="Reset Password"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-100 text-xs font-bold text-neutral-700 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Password
                          </button>

                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(u)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                                  u.IsActive
                                    ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                    : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                                }`}
                              >
                                {u.IsActive ? "Deactivate" : "Activate"}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u)}
                                title="Delete User"
                                className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-md bg-white border border-neutral-200 rounded-2xl p-6 shadow-lg space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-neutral-900">
                Reset Password — {resetTarget.FullName} (@{resetTarget.Username})
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-neutral-400 hover:text-neutral-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 mb-1">
                Naya Password (min 8 characters)
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-xl focus:outline-none focus:border-neutral-900"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-bold text-neutral-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resettingPass}
                className="px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {resettingPass ? "Saving..." : "Update Password"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}