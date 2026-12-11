const express = require("express");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");
const {
  getAllSuppliers,
  addSupplier,
  paySupplier,
  deleteSupplier,
} = require("../controllers/supplierController");

const router = express.Router();
router.use(requireAuth);

router.get("/", getAllSuppliers);
router.post("/", addSupplier);
router.post("/pay", paySupplier);
router.delete("/:id", requireRole("admin"), deleteSupplier);

module.exports = router;