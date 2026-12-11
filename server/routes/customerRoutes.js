const express = require("express");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");
const {
  getAllCustomers,
  addCustomer,
  updateCustomer,
  deleteCustomer,
} = require("../controllers/customerController");

const router = express.Router();
router.use(requireAuth);

router.get("/", getAllCustomers);
router.post("/", addCustomer);
router.put("/:id", updateCustomer);
router.delete("/:id", requireRole("admin"), deleteCustomer);

module.exports = router;