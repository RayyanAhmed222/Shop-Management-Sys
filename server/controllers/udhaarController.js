const { sql, getPool } = require("../db/connection");

function parseId(val) {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getUdhaarBalances(req, res) {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT c.Id, c.Name, c.Phone,
        ISNULL(SUM(CASE WHEN l.Type = 'Udhaar' THEN l.Amount
                        WHEN l.Type = 'Payment' THEN -l.Amount END), 0) AS Balance
      FROM Customers c
      LEFT JOIN UdhaarLedger l ON l.CustomerId = c.Id
      GROUP BY c.Id, c.Name, c.Phone
      ORDER BY Balance DESC, c.Name
    `);
    return res.json({ success: true, balances: result.recordset || [] });
  } catch (err) {
    console.error("Get Udhaar Balances Error:", err);
    return res.status(500).json({ success: false, message: "Udhaar balances load nahi ho sake" });
  }
}

async function getCustomerLedger(req, res) {
  const customerId = parseId(req.params.customerId);
  if (!customerId) {
    return res.status(400).json({ success: false, message: "Invalid customer ID" });
  }

  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .input("cid", sql.Int, customerId)
      .query(
        "SELECT * FROM UdhaarLedger WHERE CustomerId = @cid ORDER BY CreatedAt DESC, Id DESC"
      );
    return res.json({ success: true, ledger: result.recordset || [] });
  } catch (err) {
    console.error("Get Customer Ledger Error:", err);
    return res.status(500).json({ success: false, message: "Ledger load nahi ho saka" });
  }
}

async function addUdhaarEntry(req, res) {
  const { customerId, type, amount, note } = req.body || {};
  const cid = parseId(customerId);
  const numericAmount = Number(amount);

  if (!cid) {
    return res.status(400).json({ success: false, message: "Valid customer select karein" });
  }
  if (!["Udhaar", "Payment"].includes(type)) {
    return res.status(400).json({ success: false, message: "Type ghalat hai" });
  }
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ success: false, message: "Amount zero se zyada hona chahiye" });
  }

  try {
    const pool = await getPool();
    await pool
      .request()
      .input("cid", sql.Int, cid)
      .input("type", sql.NVarChar, type)
      .input("amount", sql.Decimal(18, 2), numericAmount)
      .input("note", sql.NVarChar, note ? String(note).trim() : null)
      .query(`
        INSERT INTO UdhaarLedger (CustomerId, Type, Amount, Note)
        VALUES (@cid, @type, @amount, @note)
      `);
    return res.status(201).json({ success: true });
  } catch (err) {
    console.error("Add Udhaar Entry Error:", err);
    return res.status(500).json({ success: false, message: "Udhaar entry save nahi ho saki" });
  }
}

module.exports = {
  getUdhaarBalances,
  getCustomerLedger,
  addUdhaarEntry,
};