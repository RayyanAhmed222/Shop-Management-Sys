const jwt = require("jsonwebtoken");
const { getPool, sql } = require("../db/connection");

function getJwtSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured in .env");
  }
  return process.env.JWT_SECRET;
}

async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const [scheme, token] = authHeader.split(" ");

    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Please log in.",
      });
    }

    const decoded = jwt.verify(token, getJwtSecret());
    const userId = Number(decoded?.sub);

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(401).json({
        success: false,
        message: "Invalid token payload. Please log in again.",
      });
    }

    const pool = await getPool();
    const result = await pool
      .request()
      .input("UserId", sql.Int, userId)
      .query(`
        SELECT Id, FullName, Username, Email, Role, IsActive
        FROM Users
        WHERE Id = @UserId
      `);

    const user = result.recordset[0];

    if (!user || !user.IsActive) {
      return res.status(401).json({
        success: false,
        message: "Session invalid or user account is inactive.",
      });
    }

    req.user = {
      id: user.Id,
      fullName: user.FullName,
      username: user.Username,
      email: user.Email,
      role: user.Role,
    };

    return next();
  } catch (error) {
    if (
      error?.name === "TokenExpiredError" ||
      error?.name === "JsonWebTokenError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired token. Please log in again.",
      });
    }

    console.error("Auth Middleware Error:", error);
    return res.status(500).json({
      success: false,
      message: "Authentication check failed.",
    });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Insufficient permissions.",
      });
    }

    return next();
  };
}

module.exports = {
  requireAuth,
  requireRole,
};