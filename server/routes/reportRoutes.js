const express = require("express");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");
const {
  getSalesSummary,
  getExpensesSummary,
} = require("../controllers/reportController");

const router = express.Router();
router.use(requireAuth, requireRole("admin"));

router.get("/sales", getSalesSummary);
router.get("/expenses", getExpensesSummary);

module.exports = router;