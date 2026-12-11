const { sql, getPool } = require("../db/connection");

function parsePositiveId(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

// POST /api/invoices
async function createInvoice(req, res) {
  const { customerId, items, paid: rawPaid } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Invoice mein koi product nahi hai",
    });
  }

  let tx;
  try {
    const pool = await getPool();
    tx = new sql.Transaction(pool);
    await tx.begin();

    let total = 0;
    const lines = [];

    for (const it of items) {
      const productId = parsePositiveId(it?.productId);
      const qty = Number(it?.quantity);

      if (!productId) {
        throw new Error("Product ID ghalat hai");
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        throw new Error("Quantity ghalat hai");
      }

      const r = await new sql.Request(tx)
        .input("id", sql.Int, productId)
        .query(
          "SELECT Id, Name, CostPrice, SalePrice, Stock FROM Products WITH (UPDLOCK) WHERE Id = @id"
        );
      const p = r.recordset[0];
      if (!p) {
        throw new Error("Product nahi mila");
      }
      if (Number(p.Stock) < qty) {
        throw new Error(
          `${p.Name} ka stock kam hai (sirf ${p.Stock} bacha hai)`
        );
      }

      await new sql.Request(tx)
        .input("id", sql.Int, p.Id)
        .input("qty", sql.Int, qty)
        .query("UPDATE Products SET Stock = Stock - @qty WHERE Id = @id");

      total += Number(p.SalePrice) * qty;
      lines.push({
        productId: p.Id,
        name: p.Name,
        quantity: qty,
        costPrice: Number(p.CostPrice),
        salePrice: Number(p.SalePrice),
      });
    }

    total = Math.round(total * 100) / 100;

    let paid =
      rawPaid === undefined || rawPaid === "" ? total : Number(rawPaid);
    if (!Number.isFinite(paid) || paid < 0 || paid > total) {
      throw new Error("Paid amount total se zyada ya minus nahi ho sakta");
    }
    paid = Math.round(paid * 100) / 100;

    const remaining = Math.round((total - paid) * 100) / 100;
    const validCustomerId =
      customerId === undefined || customerId === null || customerId === ""
        ? null
        : parsePositiveId(customerId);

    if (remaining > 0 && !validCustomerId) {
      throw new Error("Udhaar ke liye customer chuno");
    }

    const inv = await new sql.Request(tx)
      .input("cid", sql.Int, validCustomerId)
      .input("total", sql.Decimal(18, 2), total)
      .input("paid", sql.Decimal(18, 2), paid)
      .query(`
        INSERT INTO Invoices (CustomerId, Total, Paid)
        OUTPUT INSERTED.Id, INSERTED.CreatedAt
        VALUES (@cid, @total, @paid)
      `);

    const invoiceId = inv.recordset[0].Id;
    const createdAt = inv.recordset[0].CreatedAt;

    for (const l of lines) {
      await new sql.Request(tx)
        .input("inv", sql.Int, invoiceId)
        .input("pid", sql.Int, l.productId)
        .input("name", sql.NVarChar, l.name)
        .input("qty", sql.Int, l.quantity)
        .input("cost", sql.Decimal(18, 2), l.costPrice)
        .input("sale", sql.Decimal(18, 2), l.salePrice)
        .query(`
          INSERT INTO InvoiceItems
            (InvoiceId, ProductId, ProductName, Quantity, CostPrice, SalePrice)
          VALUES (@inv, @pid, @name, @qty, @cost, @sale)
        `);
    }

    if (remaining > 0) {
      await new sql.Request(tx)
        .input("cid", sql.Int, validCustomerId)
        .input("amount", sql.Decimal(18, 2), remaining)
        .input("note", sql.NVarChar, `Invoice #${invoiceId}`)
        .input("inv", sql.Int, invoiceId)
        .query(`
          INSERT INTO UdhaarLedger (CustomerId, Type, Amount, Note, InvoiceId)
          VALUES (@cid, 'Udhaar', @amount, @note, @inv)
        `);
    }

    await tx.commit();

    return res.status(201).json({
      success: true,
      invoiceId,
      createdAt,
      total,
      paid,
      remaining,
      items: lines,
    });
  } catch (err) {
    if (tx) {
      try {
        await tx.rollback();
      } catch {
        // ignore rollback error
      }
    }
    console.error("Create Invoice Error:", err);
    return res.status(400).json({
      success: false,
      message: err.message || "Invoice create nahi ho saki",
    });
  }
}

// GET /api/invoices
async function getAllInvoices(req, res) {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT i.*, c.Name as CustomerName,
             (
               SELECT TOP 3 STUFF((
                 SELECT ', ' + ii.ProductName + ' (x' + CAST(ii.Quantity AS VARCHAR) + ')'
                 FROM InvoiceItems ii
                 WHERE ii.InvoiceId = i.Id
                 FOR XML PATH('')
               ), 1, 2, '')
             ) as ItemsSummary
      FROM Invoices i
      LEFT JOIN Customers c ON i.CustomerId = c.Id
      ORDER BY i.CreatedAt DESC
    `);

    return res.json({
      success: true,
      invoices: result.recordset || [],
    });
  } catch (err) {
    console.error("Get Invoices Error:", err);
    return res.status(500).json({
      success: false,
      message: "Invoices load nahi huin",
    });
  }
}

// GET /api/invoices/:id/details
async function getInvoiceDetails(req, res) {
  const invoiceId = parsePositiveId(req.params.id);
  if (!invoiceId) {
    return res.status(400).json({
      success: false,
      message: "Invoice ID ghalat hai",
    });
  }

  try {
    const pool = await getPool();
    const result = await pool
      .request()
      .input("invoiceId", sql.Int, invoiceId)
      .query(`
        SELECT * FROM InvoiceItems WHERE InvoiceId = @invoiceId
      `);

    return res.json({
      success: true,
      items: result.recordset || [],
    });
  } catch (err) {
    console.error("Get Invoice Details Error:", err);
    return res.status(500).json({
      success: false,
      message: "Invoice details load nahi huin",
    });
  }
}

// POST /api/invoices/:id/return
async function returnInvoice(req, res) {
  const invoiceId = parsePositiveId(req.params.id);
  if (!invoiceId) {
    return res.status(400).json({
      success: false,
      message: "Invoice ID ghalat hai",
    });
  }

  let tx;
  try {
    const pool = await getPool();
    tx = new sql.Transaction(pool);
    await tx.begin();

    const invCheck = await new sql.Request(tx)
      .input("invoiceId", sql.Int, invoiceId)
      .query("SELECT * FROM Invoices WHERE Id = @invoiceId");

    const invoice = invCheck.recordset[0];
    if (!invoice) {
      throw new Error("Invoice nahi mili!");
    }

    const itemsResult = await new sql.Request(tx)
      .input("invoiceId", sql.Int, invoiceId)
      .query("SELECT * FROM InvoiceItems WHERE InvoiceId = @invoiceId");

    const items = itemsResult.recordset || [];

    for (const item of items) {
      await new sql.Request(tx)
        .input("productId", sql.Int, item.ProductId)
        .input("qty", sql.Int, item.Quantity)
        .query("UPDATE Products SET Stock = Stock + @qty WHERE Id = @productId");
    }

    if (invoice.CustomerId) {
      const remaining = Number(invoice.Total) - Number(invoice.Paid);
      if (remaining > 0) {
        await new sql.Request(tx)
          .input("cid", sql.Int, invoice.CustomerId)
          .input("amount", sql.Decimal(18, 2), remaining)
          .input("note", sql.NVarChar, `Return Invoice #${invoiceId}`)
          .input("inv", sql.Int, invoiceId)
          .query(`
            INSERT INTO UdhaarLedger (CustomerId, Type, Amount, Note, InvoiceId)
            VALUES (@cid, 'Payment', @amount, @note, @inv)
          `);
      }
    }

    await new sql.Request(tx)
      .input("invoiceId", sql.Int, invoiceId)
      .query("DELETE FROM InvoiceItems WHERE InvoiceId = @invoiceId");

    await new sql.Request(tx)
      .input("invoiceId", sql.Int, invoiceId)
      .query("DELETE FROM Invoices WHERE Id = @invoiceId");

    await tx.commit();

    return res.json({
      success: true,
      message: "Invoice successfully return ho gayi aur stock adjust ho gaya!",
    });
  } catch (err) {
    if (tx) {
      try {
        await tx.rollback();
      } catch {
        // ignore rollback error
      }
    }
    console.error("Return Invoice Error:", err);
    return res.status(400).json({
      success: false,
      message: err.message || "Return nahi ho saka",
    });
  }
}

module.exports = {
  createInvoice,
  getAllInvoices,
  getInvoiceDetails,
  returnInvoice,
};