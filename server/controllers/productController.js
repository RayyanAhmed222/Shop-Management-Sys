const { sql, getPool } = require("../db/connection");

function parseId(val) {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function getAllProducts(req, res) {
  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .query("SELECT * FROM Products ORDER BY Id DESC");
    return res.json({ success: true, products: result.recordset || [] });
  } catch (err) {
    console.error("Get Products Error:", err);
    return res.status(500).json({ success: false, message: "Products load nahi ho sake" });
  }
}

async function addProduct(req, res) {
  const p = req.body || {};
  const name = String(p.name || "").trim();
  const barcode = p.barcode ? String(p.barcode).trim() : null;
  const costPrice = Number(p.costPrice ?? 0);
  const salePrice = Number(p.salePrice ?? 0);
  const stock = Number(p.stock ?? 0);

  if (!name) {
    return res.status(400).json({ success: false, message: "Product ka naam likhna zaroori hai" });
  }
  if (
    !Number.isFinite(costPrice) ||
    costPrice < 0 ||
    !Number.isFinite(salePrice) ||
    salePrice < 0 ||
    !Number.isInteger(stock) ||
    stock < 0
  ) {
    return res.status(400).json({ success: false, message: "Valid prices aur stock enter karein" });
  }

  try {
    const pool = await getPool();
    await pool
      .request()
      .input("name", sql.NVarChar(150), name)
      .input("barcode", sql.NVarChar(50), barcode || null)
      .input("cost", sql.Decimal(18, 2), costPrice)
      .input("sale", sql.Decimal(18, 2), salePrice)
      .input("stock", sql.Int, stock)
      .query(`
        INSERT INTO Products (Name, Barcode, CostPrice, SalePrice, Stock)
        VALUES (@name, @barcode, @cost, @sale, @stock)
      `);
    return res.status(201).json({ success: true });
  } catch (err) {
    console.error("Add Product Error:", err);
    return res.status(500).json({ success: false, message: "Product add nahi ho saka" });
  }
}

async function addProductWithPurchase(req, res) {
  const payload = req.body || {};
  const name = String(payload.name || "").trim();
  const barcode = payload.barcode ? String(payload.barcode).trim() : null;
  const costPrice = Number(payload.costPrice);
  const salePrice = Number(payload.salePrice);
  const quantity = Number(payload.quantity ?? payload.stock);
  const supplierId = parseId(payload.supplierId);
  const paidAmount =
    payload.paidAmount === "" || payload.paidAmount == null
      ? 0
      : Number(payload.paidAmount);
  const note = payload.note ? String(payload.note).trim() : null;

  if (!name) {
    return res.status(400).json({ success: false, message: "Product ka naam likhna zaroori hai" });
  }
  if (!supplierId) {
    return res.status(400).json({ success: false, message: "Supplier select karna zaroori hai" });
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return res.status(400).json({ success: false, message: "Quantity / Stock 1 ya us se zyada hona chahiye" });
  }
  if (!Number.isFinite(costPrice) || costPrice < 0 || !Number.isFinite(salePrice) || salePrice < 0) {
    return res.status(400).json({ success: false, message: "Cost price aur sale price valid hona chahiye" });
  }
  if (!Number.isFinite(paidAmount) || paidAmount < 0) {
    return res.status(400).json({ success: false, message: "Paid amount negative nahi ho sakta" });
  }

  const totalAmount = Number((quantity * costPrice).toFixed(2));
  let transaction;

  try {
    const pool = await getPool();
    transaction = new sql.Transaction(pool);
    await transaction.begin();

    const prodResult = await new sql.Request(transaction)
      .input("name", sql.NVarChar(150), name)
      .input("barcode", sql.NVarChar(50), barcode || null)
      .input("cost", sql.Decimal(18, 2), costPrice)
      .input("sale", sql.Decimal(18, 2), salePrice)
      .input("stock", sql.Int, quantity)
      .query(`
        INSERT INTO Products (Name, Barcode, CostPrice, SalePrice, Stock)
        OUTPUT INSERTED.Id
        VALUES (@name, @barcode, @cost, @sale, @stock)
      `);

    const productId = prodResult.recordset[0].Id;

    const purchaseResult = await new sql.Request(transaction)
      .input("supplierId", sql.Int, supplierId)
      .input("totalAmount", sql.Decimal(18, 2), totalAmount)
      .input("paidAmount", sql.Decimal(18, 2), paidAmount)
      .input("note", sql.NVarChar(250), note)
      .query(`
        INSERT INTO Purchases (SupplierId, TotalAmount, PaidAmount, Note, PurchaseDate)
        OUTPUT INSERTED.Id
        VALUES (@supplierId, @totalAmount, @paidAmount, @note, GETDATE())
      `);

    const purchaseId = purchaseResult.recordset[0].Id;

    await new sql.Request(transaction)
      .input("purchaseId", sql.Int, purchaseId)
      .input("productId", sql.Int, productId)
      .input("qty", sql.Int, quantity)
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
  } catch (err) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch {
        // ignore rollback error
      }
    }
    console.error("Add Product With Purchase Error:", err);
    return res.status(500).json({ success: false, message: err.message || "Purchase ke sath product add nahi ho saka" });
  }
}

async function updateProduct(req, res) {
  const id = parseId(req.params.id ?? req.body?.id);
  const p = req.body || {};
  const name = String(p.name || "").trim();
  const barcode = p.barcode ? String(p.barcode).trim() : null;
  const costPrice = Number(p.costPrice ?? 0);
  const salePrice = Number(p.salePrice ?? 0);
  const stock = Number(p.stock ?? 0);

  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid product ID" });
  }
  if (!name) {
    return res.status(400).json({ success: false, message: "Product ka naam likhna zaroori hai" });
  }

  try {
    const pool = await getPool();
    await pool
      .request()
      .input("id", sql.Int, id)
      .input("name", sql.NVarChar(150), name)
      .input("barcode", sql.NVarChar(50), barcode || null)
      .input("cost", sql.Decimal(18, 2), costPrice)
      .input("sale", sql.Decimal(18, 2), salePrice)
      .input("stock", sql.Int, stock)
      .query(`
        UPDATE Products
        SET Name = @name, Barcode = @barcode,
            CostPrice = @cost, SalePrice = @sale, Stock = @stock
        WHERE Id = @id
      `);
    return res.json({ success: true });
  } catch (err) {
    console.error("Update Product Error:", err);
    return res.status(500).json({ success: false, message: "Product update nahi ho saka" });
  }
}

async function deleteProduct(req, res) {
  const id = parseId(req.params.id);
  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid product ID" });
  }

  try {
    const pool = await getPool();
    await pool
      .request()
      .input("id", sql.Int, id)
      .query("DELETE FROM Products WHERE Id = @id");
    return res.json({ success: true });
  } catch (err) {
    console.error("Delete Product Error:", err);
    return res.status(500).json({ success: false, message: "Product delete nahi ho saka" });
  }
}

module.exports = {
  getAllProducts,
  addProduct,
  addProductWithPurchase,
  updateProduct,
  deleteProduct,
};