const { getPool } = require("../db/connection");

async function getSalesSummary(req, res) {
  const startDate = req.query.startDate || req.body?.startDate;
  const endDate = req.query.endDate || req.body?.endDate;

  if (!startDate || !endDate) {
    return res.status(400).json({ success: false, message: "startDate aur endDate zaroori hain" });
  }

  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .input("startDate", startDate)
      .input("endDate", endDate)
      .query(`
        SELECT
          CAST(i.CreatedAt AS DATE) as SaleDate,
          COUNT(DISTINCT i.Id) as TotalInvoices,
          ISNULL(SUM(DISTINCT i.Total), 0) as TotalSales,
          ISNULL(SUM(DISTINCT i.Paid), 0) as TotalPaid,
          ISNULL(SUM((ii.SalePrice - ii.CostPrice) * ii.Quantity), 0) as TotalProfit
        FROM Invoices i
        LEFT JOIN InvoiceItems ii ON i.Id = ii.InvoiceId
        WHERE CAST(i.CreatedAt AS DATE) BETWEEN @startDate AND @endDate
        GROUP BY CAST(i.CreatedAt AS DATE)
        ORDER BY SaleDate DESC
      `);

    return res.json({ success: true, report: result.recordset || [] });
  } catch (err) {
    console.error("Sales Report Error:", err);
    return res.status(500).json({ success: false, message: "Sales report load nahi ho saki" });
  }
}

async function getExpensesSummary(req, res) {
  const startDate = req.query.startDate || req.body?.startDate;
  const endDate = req.query.endDate || req.body?.endDate;

  if (!startDate || !endDate) {
    return res.status(400).json({ success: false, message: "startDate aur endDate zaroori hain" });
  }

  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .input("startDate", startDate)
      .input("endDate", endDate)
      .query(`
        SELECT
          Title, Category, Amount, Note, ExpenseDate
        FROM Expenses
        WHERE CAST(ExpenseDate AS DATE) BETWEEN @startDate AND @endDate
        ORDER BY ExpenseDate DESC
      `);

    return res.json({ success: true, report: result.recordset || [] });
  } catch (err) {
    console.error("Expenses Report Error:", err);
    return res.status(500).json({ success: false, message: "Expenses report load nahi ho saki" });
  }
}

module.exports = {
  getSalesSummary,
  getExpensesSummary,
};