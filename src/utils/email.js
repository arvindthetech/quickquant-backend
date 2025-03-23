import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Debug environment variables
console.log('Email User:', process.env.EMAIL_USER);
console.log('Email Password:', process.env.EMAIL_PASSWORD ? '***' : 'MISSING');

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
        rejectUnauthorized: false, // Prevents SSL errors (for development/testing)
    },
});

// Function to send password reset email
export const sendPasswordResetEmail = async (email, resetLink) => {
    const mailOptions = {
        from: process.env.EMAIL_USER, // Ensure this is correct
        to: email,
        subject: 'Password Reset Request',
        html: `<p>You requested a password reset. Click the link below to reset your password:</p>
               <p><a href="${resetLink}">Reset Password</a></p>
               <p>If you didn't request this, please ignore this email.</p>`,
    };
    console.log('Sending email with options:', mailOptions); // Debug log
    try {
        const info = await transporter.sendMail(mailOptions);
        console.log('Email sent successfully!', info);
    } catch (error) {
        console.error('Error sending email:', error);
        throw error; // Re-throw the error to handle it in the route
    }
};

// Function to send contact form email
export const sendContactEmail = async ({ name, email, subject, message, suggestion }) => {
    const mailOptions = {
        from: process.env.EMAIL_USER,
        to: process.env.EMAIL_USER, 
        subject: `New Contact Form Submission: ${subject}`,
        html: `<p><strong>Name:</strong> ${name}</p>
               <p><strong>Email:</strong> ${email}</p>
               <p><strong>Subject:</strong> ${subject}</p>
               <p><strong>Message:</strong></p>
               <p>${message}</p>
               ${suggestion ? `<p><strong>Suggestion:</strong> ${suggestion}</p>` : ''}`,
    };
    console.log('Sending contact email with options:', mailOptions); // Debug log
    try {
        const info = await transporter.sendMail(mailOptions);
        console.log('Contact email sent successfully!', info);
    } catch (error) {
        console.error('Error sending contact email:', error);
        throw error; // Re-throw the error to handle it in the route
    }
};