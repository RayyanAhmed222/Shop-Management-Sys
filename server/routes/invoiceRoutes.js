const express = require("express");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");
const {
  createInvoice,
  getAllInvoices,
  getInvoiceDetails,
  returnInvoice,
} = require("../controllers/invoiceController");

const router = express.Router();

router.use(requireAuth);

router.get("/", getAllInvoices);
router.get("/:id/details", getInvoiceDetails);
router.post("/", createInvoice);
router.post("/:id/return", requireRole("admin"), returnInvoice);

module.exports = router;