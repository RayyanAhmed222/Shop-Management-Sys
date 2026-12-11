const express = require("express");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");
const { createBackup, restoreBackup } = require("../controllers/backupController");

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

router.post("/create", createBackup);
router.post("/restore", restoreBackup);

module.exports = router;