const express = require("express");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");
const {
  getAllExpenses,
  addExpense,
  deleteExpense,
} = require("../controllers/expenseController");

const router = express.Router();
router.use(requireAuth);

router.get("/", getAllExpenses);
router.post("/", addExpense);
router.delete("/:id", requireRole("admin"), deleteExpense);

module.exports = router;