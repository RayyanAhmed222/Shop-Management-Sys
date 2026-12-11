import { useEffect, useRef } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

import { AuthProvider, useAuth } from "./context/AuthContext.jsx";
import Sidebar from "./components/Sidebar.jsx";
import Navbar from "./components/Navbar.jsx";
import Login from "./pages/Login.jsx";

import Dashboard from "./pages/Dashboard.jsx";
import POS from "./pages/POS.jsx";
import Customers from "./pages/Customers.jsx";
import Udhaar from "./pages/Udhaar.jsx";
import Purchases from "./pages/Purchases.jsx";
import Suppliers from "./pages/Suppliers.jsx";
import Expenses from "./pages/Expenses.jsx";
import Reports from "./pages/Reports.jsx";
import InvoiceHistory from "./pages/InvoiceHistory.jsx";
import Backup from "./pages/Backup.jsx";
import Users from "./pages/Users.jsx";

export const currency = "Rs. ";

function RoleRoute({ allowedRoles, children }) {
  const { role } = useAuth();

  if (!allowedRoles.includes(role)) {
    return <Navigate to="/pos" replace />;
  }

  return children;
}

function ShopAppShell() {
  const { isAuthenticated, isAdmin, user, logout } = useAuth();
  const { pathname } = useLocation();
  const mainRef = useRef(null);

  const isDemoMode =
    Boolean(user?.demo) ||
    (typeof window !== "undefined" &&
      window.electronAPI?.electronVersion === "demo-web");

  useEffect(() => {
    if (isDemoMode) return;

    function onUnhandledRejection(event) {
      const msg = String(
        event?.reason?.message || event?.reason || ""
      ).toLowerCase();
      if (
        msg.includes("http 401") ||
        msg.includes("401 unauthorized") ||
        msg.includes("unauthorized") ||
        msg.includes("session expire")
      ) {
        logout();
      }
    }

    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () =>
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
  }, [logout, isDemoMode]);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [pathname]);

  if (!isAuthenticated) {
    return <Login />;
  }

  const defaultRoute = isAdmin ? "/" : "/pos";

  return (
    <div className="flex h-screen w-screen bg-[#f8fafc] font-sans text-neutral-800 overflow-hidden select-none">
      {/* SIDEBAR */}
      <Sidebar />

      {/* MAIN VIEWPORT */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* NAVBAR */}
        <Navbar />

        {/* CONTENT SCROLLABLE AREA */}
        <main
          ref={mainRef}
          className="flex-1 overflow-y-auto p-6 lg:p-8 bg-neutral-50/50"
        >
          <div className="max-w-7xl mx-auto">
            <Routes>
              <Route
                path="/"
                element={
                  isAdmin ? <Dashboard /> : <Navigate to="/pos" replace />
                }
              />

              {/* Billing / Staff Allowed Routes */}
              <Route
                path="/pos"
                element={
                  <RoleRoute allowedRoles={["admin", "user"]}>
                    <POS />
                  </RoleRoute>
                }
              />
              <Route
                path="/history"
                element={
                  <RoleRoute allowedRoles={["admin", "user"]}>
                    <InvoiceHistory />
                  </RoleRoute>
                }
              />

              {/* Admin-Only Routes */}
              <Route
                path="/users"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Users />
                  </RoleRoute>
                }
              />
              <Route
                path="/products"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Navigate to="/purchases" replace />
                  </RoleRoute>
                }
              />
              <Route
                path="/customers"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Customers />
                  </RoleRoute>
                }
              />
              <Route
                path="/udhaar"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Udhaar />
                  </RoleRoute>
                }
              />
              <Route
                path="/purchases"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Purchases />
                  </RoleRoute>
                }
              />
              <Route
                path="/suppliers"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Suppliers />
                  </RoleRoute>
                }
              />
              <Route
                path="/expenses"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Expenses />
                  </RoleRoute>
                }
              />
              <Route
                path="/reports"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Reports />
                  </RoleRoute>
                }
              />
              <Route
                path="/backup"
                element={
                  <RoleRoute allowedRoles={["admin"]}>
                    <Backup />
                  </RoleRoute>
                }
              />

              {/* Fallback */}
              <Route path="*" element={<Navigate to={defaultRoute} replace />} />
            </Routes>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ShopAppShell />
      <ToastContainer position="top-right" autoClose={3000} />
    </AuthProvider>
  );
}