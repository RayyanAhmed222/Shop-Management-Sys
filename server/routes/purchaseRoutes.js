const express = require("express");
const { requireAuth } = require("../middleware/authMiddleware");
const {
  getAllPurchases,
  addPurchase,
} = require("../controllers/purchaseController");

const router = express.Router();
router.use(requireAuth);

router.get("/", getAllPurchases);
router.post("/", addPurchase);

module.exports = router;