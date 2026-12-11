const { sql, getPool } = require("../db/connection");

function parseId(val) {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getAllCustomers(req, res) {
  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .query("SELECT * FROM Customers ORDER BY Name");
    return res.json({ success: true, customers: result.recordset || [] });
  } catch (err) {
    console.error("Get Customers Error:", err);
    return res.status(500).json({ success: false, message: "Customers load nahi ho sake" });
  }
}

async function addCustomer(req, res) {
  const { name, phone, address } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ success: false, message: "Customer ka naam zaroori hai" });
  }

  try {
    const pool = await getPool();
    await pool
      .request()
      .input("name", sql.NVarChar, String(name).trim())
      .input("phone", sql.NVarChar, phone ? String(phone).trim() : null)
      .input("address", sql.NVarChar, address ? String(address).trim() : null)
      .query(`
        INSERT INTO Customers (Name, Phone, Address)
        VALUES (@name, @phone, @address)
      `);
    return res.status(201).json({ success: true });
  } catch (err) {
    console.error("Add Customer Error:", err);
    return res.status(500).json({ success: false, message: "Customer add nahi ho saka" });
  }
}

async function updateCustomer(req, res) {
  const id = parseId(req.params.id ?? req.body?.id);
  const { name, phone, address } = req.body || {};

  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid customer ID" });
  }
  if (!name || !String(name).trim()) {
    return res.status(400).json({ success: false, message: "Customer ka naam zaroori hai" });
  }

  try {
    const pool = await getPool();
    await pool
      .request()
      .input("id", sql.Int, id)
      .input("name", sql.NVarChar, String(name).trim())
      .input("phone", sql.NVarChar, phone ? String(phone).trim() : null)
      .input("address", sql.NVarChar, address ? String(address).trim() : null)
      .query(`
        UPDATE Customers
        SET Name = @name, Phone = @phone, Address = @address
        WHERE Id = @id
      `);
    return res.json({ success: true });
  } catch (err) {
    console.error("Update Customer Error:", err);
    return res.status(500).json({ success: false, message: "Customer update nahi ho saka" });
  }
}

async function deleteCustomer(req, res) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid customer ID" });
  }

  try {
    const pool = await getPool();
    await pool
      .request()
      .input("id", sql.Int, id)
      .query("DELETE FROM Customers WHERE Id = @id");
    return res.json({ success: true });
  } catch (err) {
    console.error("Delete Customer Error:", err);
    return res.status(500).json({ success: false, message: "Customer delete nahi ho saka" });
  }
}

module.exports = {
  getAllCustomers,
  addCustomer,
  updateCustomer,
  deleteCustomer,
};