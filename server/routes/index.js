const express = require("express");
const authRoutes = require("./authRoutes");
const userRoutes = require("./userRoutes");
const dashboardRoutes = require("./dashboardRoutes");
const invoiceRoutes = require("./invoiceRoutes");
const customerRoutes = require("./customerRoutes");
const expenseRoutes = require("./expenseRoutes");
const productRoutes = require("./productRoutes");
const purchaseRoutes = require("./purchaseRoutes");
const reportRoutes = require("./reportRoutes");
const supplierRoutes = require("./supplierRoutes");
const udhaarRoutes = require("./udhaarRoutes");
const backupRoutes = require("./backupRoutes");

const router = express.Router();

router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/invoices", invoiceRoutes);
router.use("/customers", customerRoutes);
router.use("/expenses", expenseRoutes);
router.use("/products", productRoutes);
router.use("/purchases", purchaseRoutes);
router.use("/reports", reportRoutes);
router.use("/suppliers", supplierRoutes);
router.use("/udhaar", udhaarRoutes);
router.use("/backup", backupRoutes);

module.exports = router;