const { sql, getPool } = require("../db/connection");

function parseId(val) {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getAllExpenses(req, res) {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT *
      FROM Expenses
      ORDER BY ExpenseDate DESC, Id DESC
    `);
    return res.json({ success: true, expenses: result.recordset || [] });
  } catch (err) {
    console.error("Get Expenses Error:", err);
    return res.status(500).json({ success: false, message: "Expenses load nahi ho sake" });
  }
}

async function addExpense(req, res) {
  const { title, category, amount, note, expenseDate } = req.body || {};

  if (!title || !String(title).trim() || !category || !String(category).trim()) {
    return res.status(400).json({ success: false, message: "Title aur category required hain" });
  }

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ success: false, message: "Amount zero se zyada hona chahiye" });
  }

  try {
    const pool = await getPool();
    await pool
      .request()
      .input("title", sql.NVarChar(150), String(title).trim())
      .input("category", sql.NVarChar(100), String(category).trim())
      .input("amount", sql.Decimal(18, 2), numericAmount)
      .input("note", sql.NVarChar(250), note ? String(note).trim() : null)
      .input("date", sql.DateTime, expenseDate ? new Date(expenseDate) : new Date())
      .query(`
        INSERT INTO Expenses (Title, Category, Amount, Note, ExpenseDate)
        VALUES (@title, @category, @amount, @note, @date)
      `);
    return res.status(201).json({ success: true });
  } catch (err) {
    console.error("Add Expense Error:", err);
    return res.status(500).json({ success: false, message: "Expense add nahi ho saka" });
  }
}

async function deleteExpense(req, res) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid expense ID" });
  }

  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .input("id", sql.Int, id)
      .query("DELETE FROM Expenses WHERE Id = @id");

    if (!result.rowsAffected?.[0]) {
      return res.status(404).json({ success: false, message: "Expense nahi mila" });
    }
    return res.json({ success: true });
  } catch (err) {
    console.error("Delete Expense Error:", err);
    return res.status(500).json({ success: false, message: "Expense delete nahi ho saka" });
  }
}

module.exports = {
  getAllExpenses,
  addExpense,
  deleteExpense,
};