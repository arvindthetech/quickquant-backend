import express from 'express';
import Contact from '../models/Contact.js';
import { sendContactEmail } from '../utils/email.js'; // Optional: For sending emails

const router = express.Router();

// Submit contact form
router.post('/contact', async (req, res) => {
  try {
    const { name, email, subject, message, suggestion } = req.body;

    console.log('Contact Form Submission:', { name, email, subject, message, suggestion });

    // Save contact form data to the database
    const newContact = new Contact({
      name,
      email,
      subject,
      message,
      suggestion,
    });
    await newContact.save();
    console.log('Contact Form Data Saved:', newContact);

    // Send email to the support team
    await sendContactEmail({ name, email, subject, message, suggestion });
    console.log('Contact Email Sent');

    res.status(201).json({ message: 'Thank you for contacting us! We will get back to you soon.' });
  } catch (error) {
    console.error('Error submitting contact form:', error);
    res.status(500).json({ message: 'Something went wrong. Please try again later.' });
  }
});

export default router;