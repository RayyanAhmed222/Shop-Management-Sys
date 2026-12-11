const path = require("path");
const sql = require("mssql");
const { getPool, closePool } = require("../db/connection");

const BACKUP_DIR = process.env.BACKUP_DIR || "C:\\ShopBackups";

function buildBackupFilePath() {
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
  return path.win32.join(BACKUP_DIR, `ShopDB_${stamp}.bak`);
}

function isAllowedBackupFile(targetPath) {
  if (typeof targetPath !== "string" || !targetPath.trim()) return false;
  const normalizedTarget = path.win32.normalize(targetPath.trim()).toLowerCase();
  const normalizedDir =
    path.win32.normalize(BACKUP_DIR).toLowerCase().replace(/\\+$/, "") + "\\";
  return normalizedTarget.startsWith(normalizedDir) && normalizedTarget.endsWith(".bak");
}

async function createBackup(_req, res) {
  try {
    const filePath = buildBackupFilePath();
    const pool = await getPool();

    await pool
      .request()
      .input("path", sql.NVarChar, filePath)
      .query("BACKUP DATABASE ShopDB TO DISK = @path WITH INIT;");

    return res.json({
      success: true,
      filePath,
      message: "Backup server par save ho gaya",
    });
  } catch (err) {
    console.error("Backup Error:", err);
    return res.status(500).json({
      success: false,
      message: err?.message || "Backup nahi ban saka",
    });
  }
}

async function restoreBackup(req, res) {
  const { filePath, adminUser, adminPassword } = req.body || {};

  if (!filePath || !String(filePath).trim()) {
    return res.status(400).json({
      success: false,
      message: "Backup file ka path zaroori hai",
    });
  }

  if (!isAllowedBackupFile(filePath)) {
    return res.status(400).json({
      success: false,
      message: `Sirf ${BACKUP_DIR} ke andar mojood .bak file hi restore ki ja sakti hai`,
    });
  }

  if (!adminUser || !String(adminUser).trim() || !adminPassword) {
    return res.status(400).json({
      success: false,
      message: "Admin user aur admin password zaroori hain",
    });
  }

  const cleanPath = path.win32.normalize(String(filePath).trim());
  const server = process.env.DB_SERVER || process.env.SQL_SERVER || "localhost";
  const port = Number(process.env.DB_PORT || process.env.SQL_PORT || 1433);

  let adminPool = null;

  try {
    if (typeof closePool === "function") {
      await closePool();
    }

    adminPool = await new sql.ConnectionPool({
      user: String(adminUser).trim(),
      password: adminPassword,
      server,
      port,
      database: "master",
      options: {
        encrypt: false,
        trustServerCertificate: true,
      },
      requestTimeout: 300000,
    }).connect();

    await adminPool
      .request()
      .input("path", sql.NVarChar, cleanPath)
      .query(`
        ALTER DATABASE ShopDB SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
        RESTORE DATABASE ShopDB FROM DISK = @path WITH REPLACE;
        ALTER DATABASE ShopDB SET MULTI_USER;
      `);

    return res.json({
      success: true,
      restored: true,
      message: "Database kamyabi se restore ho gaya",
    });
  } catch (err) {
    console.error("Restore Error:", err);
    if (adminPool) {
      await adminPool
        .request()
        .query("ALTER DATABASE ShopDB SET MULTI_USER;")
        .catch(() => {});
    }
    return res.status(500).json({
      success: false,
      message: "Restore nahi ho saka: " + (err?.message || err),
    });
  } finally {
    if (adminPool) {
      await adminPool.close().catch(() => {});
    }
  }
}

module.exports = {
  createBackup,
  restoreBackup,
};