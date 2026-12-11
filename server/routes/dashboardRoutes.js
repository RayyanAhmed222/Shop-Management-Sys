const express = require("express");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");
const {
  getDashboardStats,
  getDashboardOverview,
} = require("../controllers/dashboardController");

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

router.get("/stats", getDashboardStats);
router.get("/overview", getDashboardOverview);

module.exports = router;