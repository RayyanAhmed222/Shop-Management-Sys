const express = require("express");
const { requireAuth, requireRole } = require("../middleware/authMiddleware");
const {
    getAllUsers,
    createUser,
    toggleUserStatus,
    adminResetUserPassword,
    deleteUser,
} = require("../controllers/userController");

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

router.get("/", getAllUsers);
router.post("/", createUser);
router.patch("/:id/status", toggleUserStatus);
router.patch("/:id/password", adminResetUserPassword);
router.delete("/:id", deleteUser);

module.exports = router;