import { useCallback, useEffect, useRef, useState } from "react";
import {
  TrendingUp,
  Filter,
  DollarSign,
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
  Receipt,
  FileText,
  RefreshCw,
} from "lucide-react";
import { useAuth, getStoredApiBaseUrl } from "../context/AuthContext.jsx";

const POLL_INTERVAL_MS = 4000;

const formatDateLocal = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const extractIsoDate = (val) => {
  if (!val) return "";
  const str = String(val);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return "";
  return formatDateLocal(d);
};

export default function Reports() {
  const { token, user, logout, serverUrl } = useAuth();

  const today = new Date();
  const todayStr = formatDateLocal(today);
  const thirtyDaysAgo = formatDateLocal(
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - 30)
  );

  const [startDate, setStartDate] = useState(thirtyDaysAgo);
  const [endDate, setEndDate] = useState(todayStr);
  const [salesReport, setSalesReport] = useState([]);
  const [expensesReport, setExpensesReport] = useState([]);
  const [activeTab, setActiveTab] = useState("sales");
  const [loading, setLoading] = useState(false);

  const isFetchingRef = useRef(false);
  const datesRef = useRef({ startDate: thirtyDaysAgo, endDate: todayStr });

  const isDemoMode =
    Boolean(user?.demo) ||
    (typeof window !== "undefined" &&
      window.electronAPI?.electronVersion === "demo-web");

  const activeBaseUrl = String(serverUrl || getStoredApiBaseUrl()).replace(
    /\/+$/,
    ""
  );

  useEffect(() => {
    datesRef.current = { startDate, endDate };
  }, [startDate, endDate]);

  const apiFetch = useCallback(
    async (path) => {
      if (!token && !isDemoMode) {
        throw new Error("Pehle login karein.");
      }
      if (!activeBaseUrl) {
        throw new Error("Server URL set nahi hai.");
      }

      const res = await fetch(`${activeBaseUrl}${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (res.status === 401 && !isDemoMode) {
        logout();
        throw new Error("Session expire ho gaya, dobara login karein.");
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data?.message || `Report API request fail ho gayi (${res.status})`
        );
      }

      return data;
    },
    [token, isDemoMode, activeBaseUrl, logout]
  );

  const buildDemoReports = useCallback(async (range) => {
    const api = typeof window !== "undefined" ? window.electronAPI : null;
    if (!api) {
      return { nextSales: [], nextExpenses: [] };
    }

    const [rawInvoices, rawExpenses] = await Promise.all([
      api.invoices?.getAll?.().catch(() => []),
      api.expenses?.getAll?.().catch(() => []),
    ]);

    const invoices = Array.isArray(rawInvoices) ? rawInvoices : [];
    const expenses = Array.isArray(rawExpenses) ? rawExpenses : [];

    const from = range?.startDate || "";
    const to = range?.endDate || "";

    const inRange = (iso) => {
      if (!iso) return false;
      if (from && iso < from) return false;
      if (to && iso > to) return false;
      return true;
    };

    const groupedByDate = new Map();

    for (const inv of invoices) {
      const dayKey = extractIsoDate(inv.CreatedAt ?? inv.createdAt);
      if (!inRange(dayKey)) continue;

      const total = Number(inv.Total ?? inv.total ?? 0) || 0;
      const paid = Number(inv.Paid ?? inv.paid ?? total) || 0;

      const itemsList = Array.isArray(inv.items)
        ? inv.items
        : Array.isArray(inv.Items)
        ? inv.Items
        : [];

      const itemsProfit = itemsList.reduce((acc, item) => {
        const qty = Number(item.Quantity ?? item.quantity ?? item.qty ?? 0) || 0;
        const salePrice = Number(item.SalePrice ?? item.salePrice ?? item.price ?? 0) || 0;
        const costPrice = Number(item.CostPrice ?? item.costPrice ?? salePrice * 0.75) || 0;
        return acc + (salePrice - costPrice) * qty;
      }, 0);

      const profit = itemsList.length > 0 ? itemsProfit : total * 0.25;

      const existing = groupedByDate.get(dayKey) || {
        SaleDate: dayKey,
        TotalInvoices: 0,
        TotalSales: 0,
        TotalPaid: 0,
        TotalProfit: 0,
      };

      existing.TotalInvoices += 1;
      existing.TotalSales += total;
      existing.TotalPaid += paid;
      existing.TotalProfit += profit;

      groupedByDate.set(dayKey, existing);
    }

    const nextSales = Array.from(groupedByDate.values()).sort((a, b) =>
      String(b.SaleDate).localeCompare(String(a.SaleDate))
    );

    const nextExpenses = expenses
      .filter((exp) =>
        inRange(extractIsoDate(exp.ExpenseDate ?? exp.CreatedAt ?? exp.createdAt))
      )
      .sort((a, b) => {
        const da = extractIsoDate(a.ExpenseDate ?? a.CreatedAt);
        const db = extractIsoDate(b.ExpenseDate ?? b.CreatedAt);
        return String(db).localeCompare(String(da));
      });

    return { nextSales, nextExpenses };
  }, []);

  const fetchReports = useCallback(
    async ({ silent = false, range } = {}) => {
      if ((!token && !isDemoMode) || isFetchingRef.current) return;
      isFetchingRef.current = true;
      if (!silent) setLoading(true);

      const activeRange = range || datesRef.current;

      try {
        if (isDemoMode) {
          const { nextSales, nextExpenses } = await buildDemoReports(activeRange);
          setSalesReport(nextSales);
          setExpensesReport(nextExpenses);
          return;
        }

        const params = new URLSearchParams({
          startDate: activeRange.startDate,
          endDate: activeRange.endDate,
        }).toString();

        const [salesRes, expensesRes] = await Promise.all([
          apiFetch(`/api/reports/sales?${params}`),
          apiFetch(`/api/reports/expenses?${params}`),
        ]);

        const nextSales = Array.isArray(salesRes?.report)
          ? salesRes.report
          : Array.isArray(salesRes?.sales)
          ? salesRes.sales
          : Array.isArray(salesRes?.data)
          ? salesRes.data
          : [];

        const nextExpenses = Array.isArray(expensesRes?.report)
          ? expensesRes.report
          : Array.isArray(expensesRes?.expenses)
          ? expensesRes.expenses
          : Array.isArray(expensesRes?.data)
          ? expensesRes.data
          : [];

        setSalesReport(nextSales);
        setExpensesReport(nextExpenses);
      } catch (err) {
        console.error("Failed to load reports:", err);
        if (!silent) {
          alert("Reports load nahi huin: " + (err?.message || err));
        }
      } finally {
        isFetchingRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [apiFetch, buildDemoReports, isDemoMode, token]
  );

  useEffect(() => {
    fetchReports({ silent: false, range: datesRef.current });

    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchReports({ silent: true });
      }
    }, POLL_INTERVAL_MS);

    const handleFocus = () => {
      fetchReports({ silent: true });
    };

    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
    };
  }, [fetchReports]);

  const applyRangeAndFetch = (nextStart, nextEnd) => {
    setStartDate(nextStart);
    setEndDate(nextEnd);
    datesRef.current = { startDate: nextStart, endDate: nextEnd };
    fetchReports({
      silent: false,
      range: { startDate: nextStart, endDate: nextEnd },
    });
  };

  const handleMonthDaysPreset = (maxDay) => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
    const clampedEndDay = Math.min(maxDay, lastDayOfMonth);

    const start = formatDateLocal(new Date(year, month, 1));
    const end = formatDateLocal(new Date(year, month, clampedEndDay));
    applyRangeAndFetch(start, end);
  };

  const totalSalesSum = salesReport.reduce(
    (acc, curr) => acc + Number(curr.TotalSales || 0),
    0
  );
  const totalProfitSum = salesReport.reduce(
    (acc, curr) => acc + Number(curr.TotalProfit || 0),
    0
  );
  const totalExpensesSum = expensesReport.reduce(
    (acc, curr) => acc + Number(curr.Amount || 0),
    0
  );
  const netIncome = totalProfitSum - totalExpensesSum;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      {/* Header Title */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-xl font-black text-neutral-900 tracking-tight flex items-center gap-2">
            <TrendingUp className="text-neutral-900" size={22} />
            Periodic Reports & Financial Analytics
          </h2>
          <p className="text-xs text-neutral-400 font-medium mt-0.5">
            Dukan ki mukammal sale, gross profit, kharchon aur net income ka analytical record.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            fetchReports({ silent: false, range: { startDate, endDate } })
          }
          disabled={loading}
          className="inline-flex items-center gap-1.5 text-xs font-bold bg-white hover:bg-neutral-50 text-neutral-700 px-3.5 py-2 rounded-xl border border-neutral-200 shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
          title="Refresh Reports Now"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          Sync
        </button>
      </div>

      {/* Date Filter Bar Card */}
      <div className="bg-white p-6 rounded-2xl border border-neutral-200 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row items-end gap-4">
          <div className="w-full sm:w-auto flex-1">
            <label className="block text-[11px] font-bold text-neutral-500 uppercase mb-1">
              From Date:
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-neutral-800 focus:outline-none focus:border-black"
            />
          </div>

          <div className="w-full sm:w-auto flex-1">
            <label className="block text-[11px] font-bold text-neutral-500 uppercase mb-1">
              To Date:
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-neutral-800 focus:outline-none focus:border-black"
            />
          </div>

          <button
            type="button"
            onClick={() =>
              fetchReports({ silent: false, range: { startDate, endDate } })
            }
            disabled={loading}
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-black hover:bg-neutral-800 text-white font-bold px-6 py-2.5 rounded-xl text-xs tracking-wide transition-all shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Filter size={15} />
            {loading ? "Generating..." : "Generate Report"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] font-bold text-neutral-400 uppercase mr-1">
            Quick Range:
          </span>
          <button
            type="button"
            onClick={() => handleMonthDaysPreset(15)}
            className="px-3 py-1 rounded-lg text-[11px] font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700 transition-colors cursor-pointer"
          >
            1 – 15
          </button>
          <button
            type="button"
            onClick={() => handleMonthDaysPreset(30)}
            className="px-3 py-1 rounded-lg text-[11px] font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700 transition-colors cursor-pointer"
          >
            1 – 30
          </button>
          <button
            type="button"
            onClick={() => applyRangeAndFetch(thirtyDaysAgo, todayStr)}
            className="px-3 py-1 rounded-lg text-[11px] font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700 transition-colors cursor-pointer"
          >
            Last 30 Days
          </button>
        </div>
      </div>

      {/* Executive Summary Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white p-5 rounded-2xl border border-neutral-200 shadow-2xs border-t-4 border-t-blue-600 flex flex-col justify-between">
          <div className="flex justify-between items-center mb-2">
            <span className="text-[11px] font-black text-neutral-400 uppercase tracking-wider">
              Total Sales
            </span>
            <span className="p-2 bg-blue-50 text-blue-600 rounded-xl">
              <ArrowUpRight size={16} />
            </span>
          </div>
          <h3 className="text-xl font-black text-neutral-900 tracking-tight">
            Rs. {totalSalesSum.toLocaleString("en-PK")}
          </h3>
          <p className="text-[10px] text-neutral-400 mt-1 font-medium">
            Selected period revenue
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-neutral-200 shadow-2xs border-t-4 border-t-emerald-500 flex flex-col justify-between">
          <div className="flex justify-between items-center mb-2">
            <span className="text-[11px] font-black text-neutral-400 uppercase tracking-wider">
              Gross Profit
            </span>
            <span className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
              <DollarSign size={16} />
            </span>
          </div>
          <h3 className="text-xl font-black text-emerald-600 tracking-tight">
            Rs. {totalProfitSum.toLocaleString("en-PK")}
          </h3>
          <p className="text-[10px] text-neutral-400 mt-1 font-medium">
            Profit from sold items
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-neutral-200 shadow-2xs border-t-4 border-t-rose-500 flex flex-col justify-between">
          <div className="flex justify-between items-center mb-2">
            <span className="text-[11px] font-black text-neutral-400 uppercase tracking-wider">
              Total Expenses
            </span>
            <span className="p-2 bg-rose-50 text-rose-600 rounded-xl">
              <ArrowDownRight size={16} />
            </span>
          </div>
          <h3 className="text-xl font-black text-rose-600 tracking-tight">
            Rs. {totalExpensesSum.toLocaleString("en-PK")}
          </h3>
          <p className="text-[10px] text-neutral-400 mt-1 font-medium">
            Operating cash outflows
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-neutral-200 shadow-2xs border-t-4 border-t-amber-500 flex flex-col justify-between">
          <div className="flex justify-between items-center mb-2">
            <span className="text-[11px] font-black text-neutral-400 uppercase tracking-wider">
              Net Income
            </span>
            <span className="p-2 bg-amber-50 text-amber-600 rounded-xl">
              <Wallet size={16} />
            </span>
          </div>
          <h3
            className={`text-xl font-black tracking-tight ${
              netIncome >= 0 ? "text-emerald-600" : "text-rose-600"
            }`}
          >
            Rs. {netIncome.toLocaleString("en-PK")}
          </h3>
          <p className="text-[10px] text-neutral-400 mt-1 font-medium">
            Gross profit minus expenses
          </p>
        </div>
      </div>

      {/* Tabs Switcher */}
      <div className="flex items-center gap-2 border-b border-neutral-200 pb-4">
        <button
          type="button"
          onClick={() => setActiveTab("sales")}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === "sales"
              ? "bg-black text-white shadow-sm"
              : "bg-white text-neutral-600 border border-neutral-200 hover:bg-neutral-50"
          }`}
        >
          <Receipt size={15} />
          Sales Breakdown Report
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("expenses")}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === "expenses"
              ? "bg-black text-white shadow-sm"
              : "bg-white text-neutral-600 border border-neutral-200 hover:bg-neutral-50"
          }`}
        >
          <FileText size={15} />
          Expenses Breakdown Report
        </button>
      </div>

      {/* Tables Section */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-6 shadow-2xs">
        {activeTab === "sales" ? (
          <div>
            <h3 className="text-sm font-black text-neutral-900 uppercase tracking-wider mb-5">
              Sales Summary By Date
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-100 text-[11px] font-black text-neutral-400 uppercase tracking-wider">
                    <th className="pb-3 px-4">Date</th>
                    <th className="pb-3 px-4">Invoices Count</th>
                    <th className="pb-3 px-4">Total Sales</th>
                    <th className="pb-3 px-4">Cash Received</th>
                    <th className="pb-3 px-4 text-right">Estimated Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-50 text-xs">
                  {salesReport.map((row, idx) => (
                    <tr
                      key={row.SaleDate ?? idx}
                      className="hover:bg-neutral-50/60 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-bold text-neutral-800">
                        {row.SaleDate
                          ? row.SaleDate.toString().split("T")[0]
                          : "-"}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-neutral-600">
                        {row.TotalInvoices} bills
                      </td>
                      <td className="py-3.5 px-4 font-extrabold text-neutral-900">
                        Rs. {Number(row.TotalSales || 0).toLocaleString("en-PK")}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-emerald-600">
                        Rs. {Number(row.TotalPaid || 0).toLocaleString("en-PK")}
                      </td>
                      <td className="py-3.5 px-4 font-black text-emerald-600 text-right">
                        Rs.{" "}
                        {Number(row.TotalProfit || 0).toLocaleString("en-PK")}
                      </td>
                    </tr>
                  ))}
                  {salesReport.length === 0 && (
                    <tr>
                      <td
                        colSpan="5"
                        className="py-12 text-center text-neutral-400 font-semibold"
                      >
                        Is duration mein koi sale record nahi mila.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div>
            <h3 className="text-sm font-black text-neutral-900 uppercase tracking-wider mb-5">
              Expenses Summary Breakdown
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-neutral-100 text-[11px] font-black text-neutral-400 uppercase tracking-wider">
                    <th className="pb-3 px-4">Date</th>
                    <th className="pb-3 px-4">Title</th>
                    <th className="pb-3 px-4">Category</th>
                    <th className="pb-3 px-4">Amount</th>
                    <th className="pb-3 px-4">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-50 text-xs">
                  {expensesReport.map((row, idx) => (
                    <tr
                      key={row.Id ?? idx}
                      className="hover:bg-neutral-50/60 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-bold text-neutral-800">
                        {row.ExpenseDate
                          ? new Date(row.ExpenseDate).toLocaleDateString("en-PK")
                          : "-"}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-neutral-900">
                        {row.Title}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 bg-neutral-100 text-neutral-700 font-semibold rounded-lg text-[11px]">
                          {row.Category}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-extrabold text-rose-600">
                        Rs. {Number(row.Amount || 0).toLocaleString("en-PK")}
                      </td>
                      <td className="py-3.5 px-4 text-neutral-600">
                        {row.Note || "-"}
                      </td>
                    </tr>
                  ))}
                  {expensesReport.length === 0 && (
                    <tr>
                      <td
                        colSpan="5"
                        className="py-12 text-center text-neutral-400 font-semibold"
                      >
                        Is duration mein koi expense record nahi mila.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}