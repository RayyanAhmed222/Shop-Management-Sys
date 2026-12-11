const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const {
  getUdhaarBalances,
  getCustomerLedger,
  addUdhaarEntry,
} = require("../controllers/udhaarController");

const router = express.Router();
router.use(requireAuth);

router.get("/balances", getUdhaarBalances);
router.get("/:customerId/ledger", getCustomerLedger);
router.post("/", addUdhaarEntry);

module.exports = router;