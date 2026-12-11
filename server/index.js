require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { getPool, closePool } = require("./db/connection");
const apiRoutes = require("./routes");

const app = express();

if (String(process.env.TRUST_PROXY || "").toLowerCase() === "true") {
  app.set("trust proxy", 1);
}

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// Malformed JSON body handler
app.use((err, _req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      success: false,
      message: "Invalid JSON payload",
    });
  }
  return next(err);
});

app.get("/api/health", async (_req, res) => {
  try {
    const pool = await getPool();

    const result = await pool.request().query(`
      SELECT
        DB_NAME() AS databaseName,
        GETDATE() AS serverTime
    `);

    const row = result?.recordset?.[0] || {};

    return res.json({
      success: true,
      message: "API and database connected successfully",
      database: row.databaseName ?? null,
      serverTime: row.serverTime ?? null,
    });
  } catch (error) {
    console.error("Health Check Error:", error);

    return res.status(500).json({
      success: false,
      message: "Database connection failed",
    });
  }
});

app.use("/api", apiRoutes);

// 404 handler for unknown /api routes
app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Central error handler
app.use((err, _req, res, _next) => {
  console.error("Unhandled Server Error:", err);

  const statusCode = Number(err?.statusCode || err?.status || 500);
  return res.status(statusCode).json({
    success: false,
    message:
      process.env.NODE_ENV === "production" && statusCode >= 500
        ? "Internal server error"
        : err?.message || "Internal server error",
  });
});

const PORT = Number(process.env.PORT || 5000);
const HOST = process.env.HOST || "0.0.0.0";

const server = app.listen(PORT, HOST, () => {
  console.log(`Shop Management API running on http://${HOST}:${PORT}`);
});

let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\nReceived ${signal}. Shutting down API server...`);

  const forceExitTimer = setTimeout(() => {
    console.error("Forced exit after shutdown timeout.");
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  server.close(async (closeErr) => {
    if (closeErr) {
      console.error("Error closing HTTP server:", closeErr);
    }

    try {
      if (typeof closePool === "function") {
        await closePool();
      }
      clearTimeout(forceExitTimer);
      process.exit(0);
    } catch (poolErr) {
      console.error("Error closing database pool:", poolErr);
      clearTimeout(forceExitTimer);
      process.exit(1);
    }
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Promise Rejection:", reason);
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
  shutdown("uncaughtException");
});