const { getPool } = require("../db/connection");

function toSafeNumber(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

// GET /api/dashboard/stats (Admin only)
async function getDashboardStats(req, res) {
  try {
    const pool = await getPool();

    const todaySalesResult = await pool.request().query(`
      SELECT
        ISNULL(SUM(Total), 0) AS TodaySales,
        COUNT(*) AS TodayInvoices
      FROM Invoices
      WHERE CAST(CreatedAt AS DATE) = CAST(GETDATE() AS DATE)
    `);

    const todayProfitResult = await pool.request().query(`
      SELECT
        ISNULL(SUM((ii.SalePrice - ii.CostPrice) * ii.Quantity), 0) AS TodayProfit
      FROM InvoiceItems ii
      INNER JOIN Invoices i ON i.Id = ii.InvoiceId
      WHERE CAST(i.CreatedAt AS DATE) = CAST(GETDATE() AS DATE)
    `);

    const todayExpensesResult = await pool.request().query(`
      SELECT ISNULL(SUM(Amount), 0) AS TodayExpenses
      FROM Expenses
      WHERE CAST(ExpenseDate AS DATE) = CAST(GETDATE() AS DATE)
    `);

    const lowStockResult = await pool.request().query(`
      SELECT TOP 5 Name, Stock, SalePrice
      FROM Products
      WHERE Stock <= 5
      ORDER BY Stock ASC
    `);

    let totalUdhaar = 0;
    try {
      const udhaarResult = await pool.request().query(`
        SELECT ISNULL(SUM(CASE WHEN Balance > 0 THEN Balance ELSE 0 END), 0) AS TotalUdhaar
        FROM Customers
      `);
      totalUdhaar = toSafeNumber(udhaarResult.recordset[0]?.TotalUdhaar, 0);
    } catch {
      totalUdhaar = 0;
    }

    const countsResult = await pool.request().query(`
      SELECT
        (SELECT COUNT(*) FROM Customers) AS TotalCustomers,
        (SELECT COUNT(*) FROM Suppliers) AS TotalSuppliers,
        (SELECT COUNT(*) FROM Invoices) AS TotalInvoices
    `);

    return res.json({
      success: true,
      todaySales: toSafeNumber(todaySalesResult.recordset[0]?.TodaySales, 0),
      todayInvoices: toSafeNumber(todaySalesResult.recordset[0]?.TodayInvoices, 0),
      todayProfit: toSafeNumber(todayProfitResult.recordset[0]?.TodayProfit, 0),
      todayExpenses: toSafeNumber(todayExpensesResult.recordset[0]?.TodayExpenses, 0),
      lowStockItems: lowStockResult.recordset || [],
      totalCustomers: toSafeNumber(countsResult.recordset[0]?.TotalCustomers, 0),
      totalSuppliers: toSafeNumber(countsResult.recordset[0]?.TotalSuppliers, 0),
      totalInvoices: toSafeNumber(countsResult.recordset[0]?.TotalInvoices, 0),
      totalUdhaar,
    });
  } catch (error) {
    console.error("Dashboard Stats Error:", error);
    return res.status(500).json({
      success: false,
      message: "Dashboard stats load nahi ho sake.",
    });
  }
}

// GET /api/dashboard/overview (Admin only)
async function getDashboardOverview(req, res) {
  try {
    const pool = await getPool();

    const [productsRes, expensesRes] = await Promise.all([
      pool.request().query(`
        SELECT *
        FROM Products
        ORDER BY Stock ASC, Name ASC
      `),
      pool.request().query(`
        SELECT *
        FROM Expenses
        ORDER BY ExpenseDate DESC, Id DESC
      `),
    ]);

    let customers = [];
    try {
      const custRes = await pool.request().query(`
        SELECT *
        FROM Customers
        ORDER BY Name ASC
      `);
      customers = custRes.recordset || [];
    } catch {
      customers = [];
    }

    let invoices = [];
    try {
      const invRes = await pool.request().query(`
        SELECT TOP 50
          i.*,
          ISNULL(c.Name, 'Walk-in') AS CustomerName,
          STUFF((
            SELECT ', ' + ISNULL(p.Name, 'Item') + ' ×' + CAST(CAST(ii.Quantity AS INT) AS VARCHAR(20))
            FROM InvoiceItems ii
            LEFT JOIN Products p ON p.Id = ii.ProductId
            WHERE ii.InvoiceId = i.Id
            FOR XML PATH(''), TYPE
          ).value('.', 'NVARCHAR(MAX)'), 1, 2, '') AS ItemsSummary
        FROM Invoices i
        LEFT JOIN Customers c ON c.Id = i.CustomerId
        ORDER BY i.CreatedAt DESC, i.Id DESC
      `);
      invoices = invRes.recordset || [];
    } catch {
      // Fallback agar CustomerId ya ProductId column name thora alag ho
      const fallbackInv = await pool.request().query(`
        SELECT TOP 50 *
        FROM Invoices
        ORDER BY CreatedAt DESC, Id DESC
      `);
      invoices = fallbackInv.recordset || [];
    }

    return res.json({
      success: true,
      products: productsRes.recordset || [],
      customers,
      expenses: expensesRes.recordset || [],
      invoices,
    });
  } catch (error) {
    console.error("Dashboard Overview Error:", error);
    return res.status(500).json({
      success: false,
      message: "Dashboard overview data load nahi ho saka.",
    });
  }
}

module.exports = {
  getDashboardStats,
  getDashboardOverview,
};