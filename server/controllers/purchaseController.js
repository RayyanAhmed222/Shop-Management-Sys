const { sql, getPool } = require("../db/connection");

function parseId(val) {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getAllPurchases(req, res) {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT p.*, s.Name as SupplierName
      FROM Purchases p
      LEFT JOIN Suppliers s ON p.SupplierId = s.Id
      ORDER BY p.PurchaseDate DESC, p.Id DESC
    `);
    return res.json({ success: true, purchases: result.recordset || [] });
  } catch (err) {
    console.error("Get Purchases Error:", err);
    return res.status(500).json({ success: false, message: "Purchases load nahi ho sakein" });
  }
}

async function addPurchase(req, res) {
  const data = req.body || {};
  const supplierId = parseId(data.supplierId);
  if (!supplierId) {
    return res.status(400).json({ success: false, message: "Supplier select karna zaroori hai" });
  }

  const paidAmount =
    data.paidAmount === "" || data.paidAmount == null
      ? 0
      : Number(data.paidAmount);
  if (!Number.isFinite(paidAmount) || paidAmount < 0) {
    return res.status(400).json({ success: false, message: "Paid amount negative nahi ho sakta" });
  }

  const note = data.note ? String(data.note).trim() : null;
  let transaction;

  try {
    const pool = await getPool();
    transaction = new sql.Transaction(pool);
    await transaction.begin();

    const hasNewProductFields =
      Boolean(String(data.name || data.productName || "").trim()) &&
      !Array.isArray(data.items);

    if (hasNewProductFields) {
      const name = String(data.name || data.productName || "").trim();
      const barcode = data.barcode ? String(data.barcode).trim() : null;
      const costPrice = Number(data.costPrice ?? 0);
      const salePrice = Number(data.salePrice ?? 0);
      const qty = Number(data.quantity ?? data.qty ?? data.stock ?? 0);

      if (!Number.isInteger(qty) || qty <= 0) {
        throw new Error("Quantity / Stock 1 ya us se zyada hona chahiye");
      }
      if (!Number.isFinite(costPrice) || costPrice < 0 || !Number.isFinite(salePrice) || salePrice < 0) {
        throw new Error("Cost price aur sale price valid hona chahiye");
      }

      const totalAmount = Number((qty * costPrice).toFixed(2));

      const prodResult = await new sql.Request(transaction)
        .input("name", sql.NVarChar(150), name)
        .input("barcode", sql.NVarChar(50), barcode || null)
        .input("cost", sql.Decimal(18, 2), costPrice)
        .input("sale", sql.Decimal(18, 2), salePrice)
        .input("stock", sql.Int, qty)
        .query(`
          INSERT INTO Products (Name, Barcode, CostPrice, SalePrice, Stock)
          OUTPUT INSERTED.Id
          VALUES (@name, @barcode, @cost, @sale, @stock)
        `);

      const productId = prodResult.recordset[0].Id;

      const pResult = await new sql.Request(transaction)
        .input("supplierId", sql.Int, supplierId)
        .input("totalAmount", sql.Decimal(18, 2), totalAmount)
        .input("paidAmount", sql.Decimal(18, 2), paidAmount)
        .input("note", sql.NVarChar(250), note)
        .query(`
          INSERT INTO Purchases (SupplierId, TotalAmount, PaidAmount, Note, PurchaseDate)
          OUTPUT INSERTED.Id
          VALUES (@supplierId, @totalAmount, @paidAmount, @note, GETDATE())
        `);

      const purchaseId = pResult.recordset[0].Id;

      await new sql.Request(transaction)
        .input("purchaseId", sql.Int, purchaseId)
        .input("productId", sql.Int, productId)
        .input("qty", sql.Int, qty)
        .input("costPrice", sql.Decimal(18, 2), costPrice)
        .query(`
          INSERT INTO PurchaseItems (PurchaseId, ProductId, Quantity, CostPrice)
          VALUES (@purchaseId, @productId, @qty, @costPrice)
        `);

      await transaction.commit();
      return res.status(201).json({
        success: true,
        productId,
        purchaseId,
        totalAmount,
      });
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new Error("Purchase mein kam az kam aik product honi chahiye");
    }

    const totalAmount = data.items.reduce(
      (sum, item) => sum + Number(item.qty || 0) * Number(item.costPrice || 0),
      0
    );

    const pResult = await new sql.Request(transaction)
      .input("supplierId", sql.Int, supplierId)
      .input("totalAmount", sql.Decimal(18, 2), totalAmount)
      .input("paidAmount", sql.Decimal(18, 2), paidAmount)
      .input("note", sql.NVarChar(250), note)
      .query(`
        INSERT INTO Purchases (SupplierId, TotalAmount, PaidAmount, Note, PurchaseDate)
        OUTPUT INSERTED.Id
        VALUES (@supplierId, @totalAmount, @paidAmount, @note, GETDATE())
      `);

    const purchaseId = pResult.recordset[0].Id;

    for (const item of data.items) {
      const productId = parseId(item?.productId);
      const qty = Number(item?.qty);
      const costPrice = Number(item?.costPrice ?? 0);

      if (!productId) {
        throw new Error("Invalid product ID in purchase items");
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        throw new Error("Item quantity 1 ya us se zyada honi chahiye");
      }

      await new sql.Request(transaction)
        .input("purchaseId", sql.Int, purchaseId)
        .input("productId", sql.Int, productId)
        .input("qty", sql.Int, qty)
        .input("costPrice", sql.Decimal(18, 2), costPrice)
        .query(`
          INSERT INTO PurchaseItems (PurchaseId, ProductId, Quantity, CostPrice)
          VALUES (@purchaseId, @productId, @qty, @costPrice)
        `);

      await new sql.Request(transaction)
        .input("productId", sql.Int, productId)
        .input("qty", sql.Int, qty)
        .query(`
          UPDATE Products
          SET Stock = Stock + @qty
          WHERE Id = @productId
        `);
    }

    await transaction.commit();
    return res.status(201).json({ success: true, purchaseId });
  } catch (err) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch {
        // ignore rollback error
      }
    }
    console.error("Add Purchase Error:", err);
    return res.status(400).json({ success: false, message: err.message || "Purchase add nahi ho saki" });
  }
}

module.exports = {
  getAllPurchases,
  addPurchase,
};