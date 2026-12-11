const bcrypt = require("bcryptjs");
const { getPool, sql } = require("../db/connection");

// GET /api/users (Admin only)
async function getAllUsers(req, res) {
    try {
        const pool = await getPool();
        const result = await pool.request().query(`
            SELECT
                Id,
                FullName,
                Username,
                Email,
                Role,
                IsActive,
                FailedLoginAttempts,
                LockedUntil,
                CreatedAt,
                UpdatedAt
            FROM Users
            ORDER BY
                CASE WHEN Role = 'admin' THEN 0 ELSE 1 END,
                CreatedAt DESC
        `);

        return res.json({
            success: true,
            users: result.recordset,
        });
    } catch (error) {
        console.error("Get Users Error:", error);
        return res.status(500).json({
            success: false,
            message: "Users list load nahi ho saki.",
        });
    }
}

// POST /api/users (Admin only)
async function createUser(req, res) {
    try {
        const fullName = String(req.body.fullName || "").trim();
        const username = String(req.body.username || "").trim();
        const email = String(req.body.email || "").trim().toLowerCase();
        const password = String(req.body.password || "");
        const role = req.body.role === "admin" ? "admin" : "user";

        if (!fullName || !username || !email || !password) {
            return res.status(400).json({
                success: false,
                message: "Full Name, Username, Email aur Password sab zaroori hain.",
            });
        }

        if (username.length < 3 || /\s/.test(username)) {
            return res.status(400).json({
                success: false,
                message: "Username kam az kam 3 characters ka ho aur usmein space na ho.",
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Password kam az kam 8 characters ka hona chahiye.",
            });
        }

        const pool = await getPool();

        const duplicateCheck = await pool
            .request()
            .input("Username", sql.NVarChar(80), username.toLowerCase())
            .input("Email", sql.NVarChar(180), email)
            .query(`
                SELECT TOP 1 Id
                FROM Users
                WHERE LOWER(Username) = @Username OR LOWER(Email) = @Email
            `);

        if (duplicateCheck.recordset.length > 0) {
            return res.status(409).json({
                success: false,
                message: "Yeh Username ya Email pehle se kisi user ke paas maujood hai.",
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const insertResult = await pool
            .request()
            .input("FullName", sql.NVarChar(120), fullName)
            .input("Username", sql.NVarChar(80), username)
            .input("Email", sql.NVarChar(180), email)
            .input("PasswordHash", sql.NVarChar(255), passwordHash)
            .input("Role", sql.NVarChar(20), role)
            .query(`
                INSERT INTO Users (FullName, Username, Email, PasswordHash, Role, IsActive)
                OUTPUT
                    INSERTED.Id,
                    INSERTED.FullName,
                    INSERTED.Username,
                    INSERTED.Email,
                    INSERTED.Role,
                    INSERTED.IsActive,
                    INSERTED.CreatedAt
                VALUES (@FullName, @Username, @Email, @PasswordHash, @Role, 1)
            `);

        return res.status(201).json({
            success: true,
            message: "Naya user kamyabi se ban gaya.",
            user: insertResult.recordset[0],
        });
    } catch (error) {
        console.error("Create User Error:", error);
        return res.status(500).json({
            success: false,
            message: "User create karne mein masla aaya.",
        });
    }
}

// PATCH /api/users/:id/status (Activate / Deactivate staff)
async function toggleUserStatus(req, res) {
    try {
        const targetId = Number(req.params.id);
        const isActive = Boolean(req.body.isActive);

        if (!targetId) {
            return res.status(400).json({ success: false, message: "Invalid user ID." });
        }

        if (targetId === req.user.id && !isActive) {
            return res.status(400).json({
                success: false,
                message: "Aap apna hi Admin account deactivate nahi kar sakte.",
            });
        }

        const pool = await getPool();
        await pool
            .request()
            .input("Id", sql.Int, targetId)
            .input("IsActive", sql.Bit, isActive ? 1 : 0)
            .query(`
                UPDATE Users
                SET
                    IsActive = @IsActive,
                    FailedLoginAttempts = 0,
                    LockedUntil = NULL,
                    UpdatedAt = GETDATE()
                WHERE Id = @Id
            `);

        return res.json({
            success: true,
            message: isActive ? "User account active kar diya gaya." : "User account deactivate kar diya gaya.",
        });
    } catch (error) {
        console.error("Toggle User Status Error:", error);
        return res.status(500).json({
            success: false,
            message: "User status update nahi ho saka.",
        });
    }
}

// PATCH /api/users/:id/password (Admin sets/resets staff password)
async function adminResetUserPassword(req, res) {
    try {
        const targetId = Number(req.params.id);
        const newPassword = String(req.body.newPassword || "");

        if (!targetId || newPassword.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Naya password kam az kam 8 characters ka hona chahiye.",
            });
        }

        const passwordHash = await bcrypt.hash(newPassword, 12);
        const pool = await getPool();

        await pool
            .request()
            .input("Id", sql.Int, targetId)
            .input("PasswordHash", sql.NVarChar(255), passwordHash)
            .query(`
                UPDATE Users
                SET
                    PasswordHash = @PasswordHash,
                    FailedLoginAttempts = 0,
                    LockedUntil = NULL,
                    UpdatedAt = GETDATE()
                WHERE Id = @Id
            `);

        return res.json({
            success: true,
            message: "User ka password update kar diya gaya.",
        });
    } catch (error) {
        console.error("Admin Reset User Password Error:", error);
        return res.status(500).json({
            success: false,
            message: "Password update nahi ho saka.",
        });
    }
}

// DELETE /api/users/:id (Remove staff user)
async function deleteUser(req, res) {
    try {
        const targetId = Number(req.params.id);

        if (!targetId) {
            return res.status(400).json({ success: false, message: "Invalid user ID." });
        }

        if (targetId === req.user.id) {
            return res.status(400).json({
                success: false,
                message: "Aap apna hi Admin account delete nahi kar sakte.",
            });
        }

        const pool = await getPool();
        await pool
            .request()
            .input("Id", sql.Int, targetId)
            .query(`DELETE FROM Users WHERE Id = @Id`);

        return res.json({
            success: true,
            message: "User delete kar diya gaya.",
        });
    } catch (error) {
        console.error("Delete User Error:", error);
        return res.status(500).json({
            success: false,
            message: "User delete nahi ho saka (agar is user ka record linked ho to isay Deactivate kar dein).",
        });
    }
}

module.exports = {
    getAllUsers,
    createUser,
    toggleUserStatus,
    adminResetUserPassword,
    deleteUser,
};