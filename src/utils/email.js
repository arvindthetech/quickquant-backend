import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sendViaBrevo = async ({ to, subject, html, replyTo }) => {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.EMAIL_FROM || process.env.EMAIL_USER;
  const senderName = process.env.EMAIL_FROM_NAME || 'QuickQuant';

  if (!senderEmail) {
    throw new Error('EMAIL_FROM or EMAIL_USER must be set when using BREVO_API_KEY');
  }

  const payload = {
    sender: { name: senderName, email: senderEmail },
    to: [{ email: to }],
    subject,
    htmlContent: html,
  };
  if (replyTo) {
    payload.replyTo = { email: replyTo };
  }

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Brevo API error (${response.status}): ${errorText}`);
  }
};

const sendViaResend = async ({ to, subject, html, replyTo }) => {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || process.env.EMAIL_USER;

  if (!from) {
    throw new Error('EMAIL_FROM or EMAIL_USER must be set when using RESEND_API_KEY');
  }

  const payload = {
    from,
    to: [to],
    subject,
    html,
  };
  if (replyTo) {
    payload.reply_to = replyTo;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Resend API error (${response.status}): ${errorText}`);
  }
};

const sendViaSmtp = async ({ to, subject, html, replyTo }) => {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASSWORD;
  if (!user || !pass) {
    const err = new Error('No email provider configured (set BREVO_API_KEY, RESEND_API_KEY, or EMAIL_USER/EMAIL_PASSWORD)');
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: Number(process.env.SMTP_PORT || 465) === 465,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  await transporter.sendMail({
    from: process.env.EMAIL_FROM || user,
    to,
    replyTo,
    subject,
    html,
  });
};

export const getEmailTransportName = () => {
  if (process.env.RESEND_API_KEY) return 'resend';
  if (process.env.BREVO_API_KEY) return 'brevo';
  if (process.env.EMAIL_USER && process.env.EMAIL_PASSWORD) return 'smtp';
  return 'none';
};

const sendEmail = async (message) => {
  const transport = getEmailTransportName();
  if (transport === 'resend') {
    return sendViaResend(message);
  }
  if (transport === 'brevo') {
    return sendViaBrevo(message);
  }
  return sendViaSmtp(message);
};

export const sendPasswordResetEmail = async (email, resetLink) => {
  const safeLink = escapeHtml(resetLink);

  await sendEmail({
    to: email,
    subject: 'Password Reset Request - QuickQuant',
    html: `<p>You requested a password reset for your QuickQuant account.</p>
           <p>Click the link below to reset your password (valid for 1 hour):</p>
           <p><a href="${safeLink}">Reset Password</a></p>
           <p>If you didn't request this, please ignore this email.</p>`,
  });
};

export const sendContactEmail = async ({
  name,
  email,
  subject,
  message,
  suggestion,
}) => {
  const recipient = process.env.CONTACT_TO_EMAIL || process.env.EMAIL_USER || process.env.EMAIL_FROM;
  if (!recipient) {
    throw new Error('No recipient email configured for contact notifications');
  }

  await sendEmail({
    to: recipient,
    replyTo: email,
    subject: `New Contact Form Submission: ${subject}`,
    html: `<p><strong>Name:</strong> ${escapeHtml(name)}</p>
           <p><strong>Email:</strong> ${escapeHtml(email)}</p>
           <p><strong>Subject:</strong> ${escapeHtml(subject)}</p>
           <p><strong>Message:</strong></p>
           <p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>
           ${
             suggestion
               ? `<p><strong>Suggestion:</strong></p><p>${escapeHtml(suggestion).replace(/\n/g, '<br>')}</p>`
               : ''
           }`,
  });
};