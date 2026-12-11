const nodemailer = require("nodemailer");

function createTransporter() {
    return nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port: Number(process.env.SMTP_PORT || 587),
        secure: false,
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
        },
    });
}

async function sendOtpEmail(toEmail, otpCode, fullName = "User") {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
        throw new Error("SMTP credentials are not configured in .env");
    }

    const transporter = createTransporter();

    await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: toEmail,
        subject: "Password Reset OTP Code - Shop Management",
        text: `Assalam-o-Alaikum ${fullName},\n\nAapka password reset OTP code hai: ${otpCode}\nYeh code 10 minutes tak valid hai.\n\nAgar aapne yeh request nahi ki to is email ko ignore kar dein.`,
        html: `
            <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #222;">
                <h3>Password Reset Request</h3>
                <p>Assalam-o-Alaikum <strong>${fullName}</strong>,</p>
                <p>Aapka password reset OTP code hai:</p>
                <div style="font-size: 26px; font-weight: bold; letter-spacing: 6px; padding: 12px 18px; background: #f4f4f4; display: inline-block; border-radius: 6px;">
                    ${otpCode}
                </div>
                <p style="margin-top: 12px;">Yeh code <strong>10 minutes</strong> tak valid hai.</p>
                <p style="color: #666; font-size: 13px;">Agar aapne yeh request nahi ki to is email ko ignore kar dein.</p>
            </div>
        `,
    });
}

module.exports = {
    sendOtpEmail,
};