const express = require("express");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");
const {
  getAllProducts,
  addProduct,
  addProductWithPurchase,
  updateProduct,
  deleteProduct,
} = require("../controllers/productController");

const router = express.Router();
router.use(requireAuth);

router.get("/", getAllProducts);
router.post("/", addProduct);
router.post("/with-purchase", addProductWithPurchase);
router.put("/:id", updateProduct);
router.delete("/:id", requireRole("admin"), deleteProduct);

module.exports = router;