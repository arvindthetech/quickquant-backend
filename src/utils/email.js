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

const createTransporter = () =>
  nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
  });

export const sendPasswordResetEmail = async (email, resetLink) => {
  const transporter = createTransporter();
  const safeLink = escapeHtml(resetLink);

  const mailOptions = {
    from: process.env.EMAIL_USER,
    to: email,
    subject: 'Password Reset Request - QuickQuant',
    html: `<p>You requested a password reset for your QuickQuant account.</p>
           <p>Click the link below to reset your password (valid for 1 hour):</p>
           <p><a href="${safeLink}">Reset Password</a></p>
           <p>If you didn't request this, please ignore this email.</p>`,
  };

  await transporter.sendMail(mailOptions);
};

export const sendContactEmail = async ({
  name,
  email,
  subject,
  message,
  suggestion,
}) => {
  const transporter = createTransporter();

  const mailOptions = {
    from: process.env.EMAIL_USER,
    to: process.env.EMAIL_USER,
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
  };

  await transporter.sendMail(mailOptions);
};