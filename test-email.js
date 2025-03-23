/* import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Create a transporter object
const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com', // Gmail SMTP
  port: 465, // 465 for SSL
  secure: true, // Use SSL
  auth: {
    user: process.env.EMAIL_USER, // Your email address
    pass: process.env.EMAIL_PASSWORD, // Your email password or app password
  },
  tls: {
    rejectUnauthorized: false, // Prevents SSL errors
  },
});

// Define email options
const mailOptions = {
  from: process.env.EMAIL_USER, // Sender address
  to: process.env.EMAIL_USER, // Receiver address (can be the same as sender for testing)
  subject: 'Test Email from Nodemailer', // Subject line
  text: 'This is a test email sent using Nodemailer.', // Plain text body
};

// Send the email
transporter.sendMail(mailOptions, (error, info) => {
  if (error) {
    console.error('Error sending email:', error);
  } else {
    console.log('Email sent successfully!', info.response);
  }
}); */

const nodemailer = require('nodemailer');

async function testSMTP() {
  let transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: 'your-email@gmail.com',
      pass: 'your-app-password'
    }
  });

  try {
    let info = await transporter.verify();
    console.log('SMTP Connected:', info);
  } catch (error) {
    console.error('SMTP Error:', error);
  }
}

testSMTP();
