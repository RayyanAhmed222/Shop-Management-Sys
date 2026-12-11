const sql = require("mssql");
require("dotenv").config();

function buildConfig() {
  return {
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    server: process.env.DB_SERVER,
    port: Number(process.env.DB_PORT || 1433),
    database: process.env.DB_NAME,

    options: {
      encrypt: false,
      trustServerCertificate: true,
    },

    pool: {
      max: 10,
      min: 0,
      idleTimeoutMillis: 30000,
    },

    connectionTimeout: 15000,
    requestTimeout: 30000,
  };
}

let poolPromise = null;

async function getPool() {
  if (!poolPromise) {
    const config = buildConfig();
    const pool = new sql.ConnectionPool(config);

    pool.on("error", (error) => {
      console.error("SQL Pool Error:", error);
      poolPromise = null;
    });

    poolPromise = pool.connect().catch((error) => {
      poolPromise = null;
      throw error;
    });
  }

  return poolPromise;
}

async function closePool() {
  if (poolPromise) {
    const pool = await poolPromise.catch(() => null);
    poolPromise = null;

    if (pool && typeof pool.close === "function") {
      await pool.close().catch(() => {});
    }
  }
}

async function resetPool() {
  await closePool();
  return getPool();
}

module.exports = {
  sql,
  getPool,
  closePool,
  resetPool,
};