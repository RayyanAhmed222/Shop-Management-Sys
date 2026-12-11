const { sql, getPool } = require("../db/connection");

function parseId(val) {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getAllSuppliers(req, res) {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT s.*,
        (
          ISNULL((SELECT SUM(TotalAmount) FROM Purchases WHERE SupplierId = s.Id), 0)
          - ISNULL((SELECT SUM(PaidAmount) FROM Purchases WHERE SupplierId = s.Id), 0)
          - ISNULL((SELECT SUM(Amount) FROM SupplierPayments WHERE SupplierId = s.Id), 0)
        ) as Balance
      FROM Suppliers s
      ORDER BY s.Id DESC
    `);
    return res.json({ success: true, suppliers: result.recordset || [] });
  } catch (err) {
    console.error("Get Suppliers Error:", err);
    return res.status(500).json({ success: false, message: "Suppliers load nahi ho sake" });
  }
}

async function addSupplier(req, res) {
  const { name, phone, address } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ success: false, message: "Supplier ka naam required hai" });
  }

  try {
    const pool = await getPool();
    await pool
      .request()
      .input("name", sql.NVarChar(150), String(name).trim())
      .input("phone", sql.NVarChar(50), phone ? String(phone).trim() : null)
      .input("address", sql.NVarChar(250), address ? String(address).trim() : null)
      .query(`
        INSERT INTO Suppliers (Name, Phone, Address)
        VALUES (@name, @phone, @address)
      `);
    return res.status(201).json({ success: true });
  } catch (err) {
    console.error("Add Supplier Error:", err);
    return res.status(500).json({ success: false, message: "Supplier add nahi ho saka" });
  }
}

async function paySupplier(req, res) {
  const supplierId = parseId(req.body?.supplierId ?? req.params?.id);
  const amount = Number(req.body?.amount);
  const note = req.body?.note ? String(req.body.note).trim() : "Cash Payment";

  if (!supplierId || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ success: false, message: "Valid supplier aur amount lazmi hai" });
  }

  try {
    const pool = await getPool();
    await pool
      .request()
      .input("supplierId", sql.Int, supplierId)
      .input("amount", sql.Decimal(18, 2), amount)
      .input("note", sql.NVarChar(250), note)
      .query(`
        INSERT INTO SupplierPayments (SupplierId, Amount, Note)
        VALUES (@supplierId, @amount, @note)
      `);
    return res.status(201).json({ success: true });
  } catch (err) {
    console.error("Pay Supplier Error:", err);
    return res.status(500).json({ success: false, message: "Payment record nahi ho saki" });
  }
}

async function deleteSupplier(req, res) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid supplier ID" });
  }

  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .input("id", sql.Int, id)
      .query("DELETE FROM Suppliers WHERE Id = @id");

    if (!result.rowsAffected?.[0]) {
      return res.status(404).json({ success: false, message: "Supplier nahi mila" });
    }
    return res.json({ success: true });
  } catch (err) {
    console.error("Delete Supplier Error:", err);
    return res.status(500).json({ success: false, message: "Supplier delete nahi ho saka" });
  }
}

module.exports = {
  getAllSuppliers,
  addSupplier,
  paySupplier,
  deleteSupplier,
};