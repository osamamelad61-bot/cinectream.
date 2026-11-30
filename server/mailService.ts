import nodemailer from "nodemailer";

interface MailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

const getTransporter = () => {
  const host = process.env.SMTP_HOST;
  const port = parseInt(process.env.SMTP_PORT || "587");
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    console.warn("SMTP configuration missing. Emails will be logged to console instead.");
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: {
      user,
      pass,
    },
  });
};

export const sendEmail = async (options: MailOptions) => {
  const transporter = getTransporter();
  const sanitizeHeader = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
  const from = sanitizeHeader(process.env.SMTP_FROM || "notifications@lionstream.app");
  const safeTo = sanitizeHeader(options.to);
  const safeSubject = sanitizeHeader(options.subject).slice(0, 200);

  if (!transporter) {
    console.log("--- EMAIL NOTIFICATION (SMTP NOT CONFIGURED) ---");
    console.log(`To: ${safeTo}`);
    console.log(`Subject: ${safeSubject}`);
    console.log("------------------------------------------------");
    return { success: true, mock: true };
  }

  try {
    const info = await transporter.sendMail({
      from,
      to: safeTo,
      subject: safeSubject,
      text: options.text,
      html: options.html,
    });
    console.log("Email sent: %s", info.messageId);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error("Failed to send email:", error);
    return { success: false, error };
  }
};
