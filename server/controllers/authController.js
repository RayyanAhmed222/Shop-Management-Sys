const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { getPool, sql } = require("../db/connection");
const { sendOtpEmail } = require("../utils/mailer");

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const OTP_EXPIRY_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;
const OTP_SEND_TIMEOUT_MS = 10000;

function getJwtSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured in .env");
  }
  return process.env.JWT_SECRET;
}

function getResetSecret() {
  if (!process.env.RESET_TOKEN_SECRET) {
    throw new Error("RESET_TOKEN_SECRET is not configured in .env");
  }
  return process.env.RESET_TOKEN_SECRET;
}

function generateSixDigitOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}

function withTimeout(promise, ms, label = "Operation timed out") {
  let timerId;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => reject(new Error(label)), ms);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timerId);
  });
}

async function findUserByIdentifier(pool, identifier) {
  const cleanId = String(identifier || "").trim().toLowerCase();
  if (!cleanId) return null;

  const result = await pool
    .request()
    .input("Identifier", sql.NVarChar(180), cleanId)
    .query(`
      SELECT TOP 1
        Id, FullName, Username, Email, PasswordHash, Role,
        IsActive, FailedLoginAttempts, LockedUntil
      FROM Users
      WHERE LOWER(Username) = @Identifier OR LOWER(Email) = @Identifier
    `);

  return result.recordset[0] || null;
}

async function login(req, res) {
  try {
    const identifier =
      req.body.identifier || req.body.username || req.body.email;
    const password = req.body.password;

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: "Username/email and password are required.",
      });
    }

    const pool = await getPool();
    const user = await findUserByIdentifier(pool, identifier);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials.",
      });
    }

    if (!user.IsActive) {
      return res.status(403).json({
        success: false,
        message: "This account is deactivated. Contact admin.",
      });
    }

    if (user.LockedUntil && new Date(user.LockedUntil) > new Date()) {
      const remainingMins = Math.ceil(
        (new Date(user.LockedUntil).getTime() - Date.now()) / 60000
      );
      return res.status(423).json({
        success: false,
        message: `Too many failed attempts. Try again in ${remainingMins} minute(s).`,
      });
    }

    const isMatch = await bcrypt.compare(String(password), user.PasswordHash);

    if (!isMatch) {
      const nextAttempts = Number(user.FailedLoginAttempts || 0) + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_LOGINS;

      await pool
        .request()
        .input("UserId", sql.Int, user.Id)
        .input("Attempts", sql.Int, shouldLock ? 0 : nextAttempts)
        .input(
          "LockedUntil",
          sql.DateTime,
          shouldLock ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000) : null
        )
        .query(`
          UPDATE Users
          SET
            FailedLoginAttempts = @Attempts,
            LockedUntil = @LockedUntil,
            UpdatedAt = GETDATE()
          WHERE Id = @UserId
        `);

      return res.status(401).json({
        success: false,
        message: shouldLock
          ? `Account locked for ${LOCK_MINUTES} minutes due to failed attempts.`
          : "Invalid credentials.",
      });
    }

    await pool
      .request()
      .input("UserId", sql.Int, user.Id)
      .query(`
        UPDATE Users
        SET
          FailedLoginAttempts = 0,
          LockedUntil = NULL,
          UpdatedAt = GETDATE()
        WHERE Id = @UserId
      `);

    const token = jwt.sign(
      {
        sub: user.Id,
        username: user.Username,
        role: user.Role,
      },
      getJwtSecret(),
      { expiresIn: process.env.JWT_EXPIRES_IN || "24h" }
    );

    return res.json({
      success: true,
      message: "Login successful.",
      token,
      user: {
        id: user.Id,
        fullName: user.FullName,
        username: user.Username,
        email: user.Email,
        role: user.Role,
      },
    });
  } catch (error) {
    console.error("Login Error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to process login right now.",
    });
  }
}

async function forgotPassword(req, res) {
  try {
    const identifier =
      req.body.identifier || req.body.email || req.body.username;

    if (!identifier) {
      return res.status(400).json({
        success: false,
        message: "Please enter your registered email or username.",
      });
    }

    const pool = await getPool();
    const user = await findUserByIdentifier(pool, identifier);

    const genericResponse = {
      success: true,
      message:
        "If an active account matches, an OTP code has been sent to its Gmail.",
    };

    if (!user || !user.IsActive || !user.Email) {
      return res.json(genericResponse);
    }

    const otpCode = generateSixDigitOtp();
    const codeHash = await bcrypt.hash(otpCode, 10);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    await pool
      .request()
      .input("UserId", sql.Int, user.Id)
      .query(`
        UPDATE PasswordResetCodes
        SET UsedAt = GETDATE()
        WHERE UserId = @UserId AND UsedAt IS NULL
      `);

    const insertResult = await pool
      .request()
      .input("UserId", sql.Int, user.Id)
      .input("CodeHash", sql.NVarChar(255), codeHash)
      .input("ExpiresAt", sql.DateTime, expiresAt)
      .output("InsertedId", sql.Int)
      .query(`
        INSERT INTO PasswordResetCodes (UserId, CodeHash, ExpiresAt)
        VALUES (@UserId, @CodeHash, @ExpiresAt);
        SET @InsertedId = SCOPE_IDENTITY();
      `);

    const resetCodeId = insertResult.output.InsertedId;

    try {
      await withTimeout(
        sendOtpEmail(user.Email, otpCode, user.FullName),
        OTP_SEND_TIMEOUT_MS,
        "OTP email sending timed out (check internet / SMTP)."
      );
    } catch (mailError) {
      await pool
        .request()
        .input("Id", sql.Int, resetCodeId)
        .query(`DELETE FROM PasswordResetCodes WHERE Id = @Id`);

      console.error("OTP Email Error:", mailError);
      return res.status(503).json({
        success: false,
        message:
          "OTP email nahi ja saka. Internet ya SMTP settings check karein.",
      });
    }

    return res.json(genericResponse);
  } catch (error) {
    console.error("Forgot Password Error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not process forgot password request.",
    });
  }
}

async function verifyOtp(req, res) {
  try {
    const identifier =
      req.body.identifier || req.body.email || req.body.username;
    const otp = String(req.body.otp || req.body.code || "").trim();

    if (!identifier || !otp) {
      return res.status(400).json({
        success: false,
        message: "Email/username and 6-digit OTP are required.",
      });
    }

    const pool = await getPool();
    const user = await findUserByIdentifier(pool, identifier);

    if (!user || !user.IsActive) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired OTP.",
      });
    }

    const codeResult = await pool
      .request()
      .input("UserId", sql.Int, user.Id)
      .query(`
        SELECT TOP 1 Id, CodeHash, ExpiresAt, AttemptCount, UsedAt
        FROM PasswordResetCodes
        WHERE UserId = @UserId AND UsedAt IS NULL
        ORDER BY CreatedAt DESC
      `);

    const record = codeResult.recordset[0];

    if (!record) {
      return res.status(400).json({
        success: false,
        message: "No active OTP found. Please request a new code.",
      });
    }

    if (new Date(record.ExpiresAt) <= new Date()) {
      await pool
        .request()
        .input("Id", sql.Int, record.Id)
        .query(`UPDATE PasswordResetCodes SET UsedAt = GETDATE() WHERE Id = @Id`);

      return res.status(400).json({
        success: false,
        message: "OTP has expired. Please request a new code.",
      });
    }

    if (Number(record.AttemptCount || 0) >= MAX_OTP_ATTEMPTS) {
      await pool
        .request()
        .input("Id", sql.Int, record.Id)
        .query(`UPDATE PasswordResetCodes SET UsedAt = GETDATE() WHERE Id = @Id`);

      return res.status(429).json({
        success: false,
        message: "Too many incorrect OTP attempts. Request a new OTP.",
      });
    }

    const isValidOtp = await bcrypt.compare(otp, record.CodeHash);

    if (!isValidOtp) {
      await pool
        .request()
        .input("Id", sql.Int, record.Id)
        .query(`
          UPDATE PasswordResetCodes
          SET AttemptCount = AttemptCount + 1
          WHERE Id = @Id
        `);

      return res.status(400).json({
        success: false,
        message: "Incorrect OTP code.",
      });
    }

    const resetToken = jwt.sign(
      {
        sub: user.Id,
        resetCodeId: record.Id,
        purpose: "password_reset",
      },
      getResetSecret(),
      { expiresIn: "10m" }
    );

    return res.json({
      success: true,
      message: "OTP verified. You can now set a new password.",
      resetToken,
    });
  } catch (error) {
    console.error("Verify OTP Error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to verify OTP.",
    });
  }
}

async function resetPassword(req, res) {
  try {
    const resetToken = req.body.resetToken;
    const newPassword = String(
      req.body.newPassword || req.body.password || ""
    );

    if (!resetToken || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Reset token and new password are required.",
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: "New password must be at least 8 characters long.",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(resetToken, getResetSecret());
    } catch {
      return res.status(401).json({
        success: false,
        message:
          "Invalid or expired reset session. Please verify OTP again.",
      });
    }

    if (
      decoded.purpose !== "password_reset" ||
      !decoded.sub ||
      !decoded.resetCodeId
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid reset token.",
      });
    }

    const pool = await getPool();

    const codeCheck = await pool
      .request()
      .input("Id", sql.Int, Number(decoded.resetCodeId))
      .input("UserId", sql.Int, Number(decoded.sub))
      .query(`
        SELECT TOP 1 Id, ExpiresAt, UsedAt
        FROM PasswordResetCodes
        WHERE Id = @Id AND UserId = @UserId
      `);

    const otpRecord = codeCheck.recordset[0];

    if (
      !otpRecord ||
      otpRecord.UsedAt ||
      new Date(otpRecord.ExpiresAt) <= new Date()
    ) {
      return res.status(400).json({
        success: false,
        message: "Reset session has already been used or expired.",
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      await new sql.Request(transaction)
        .input("UserId", sql.Int, Number(decoded.sub))
        .input("PasswordHash", sql.NVarChar(255), passwordHash)
        .query(`
          UPDATE Users
          SET
            PasswordHash = @PasswordHash,
            FailedLoginAttempts = 0,
            LockedUntil = NULL,
            UpdatedAt = GETDATE()
          WHERE Id = @UserId
        `);

      await new sql.Request(transaction)
        .input("Id", sql.Int, Number(decoded.resetCodeId))
        .query(`
          UPDATE PasswordResetCodes
          SET UsedAt = GETDATE()
          WHERE Id = @Id
        `);

      await transaction.commit();
    } catch (txError) {
      await transaction.rollback();
      throw txError;
    }

    return res.json({
      success: true,
      message:
        "Password updated successfully. Please log in with your new password.",
    });
  } catch (error) {
    console.error("Reset Password Error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to reset password.",
    });
  }
}

module.exports = {
  login,
  forgotPassword,
  verifyOtp,
  resetPassword,
};