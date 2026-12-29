import express from 'express';
import Contact from '../models/Contact.js';
import { sendContactEmail } from '../utils/email.js';

const router = express.Router();

router.post('/contact', async (req, res) => {
  try {
    const { name, email, subject, message, suggestion } = req.body;

    if (!name || !email || !subject || !message) {
      return res
        .status(400)
        .json({ message: 'Name, email, subject, and message are required.' });
    }

    const newContact = new Contact({
      name: String(name).trim(),
      email: String(email).trim(),
      subject: String(subject).trim(),
      message: String(message).trim(),
      suggestion: suggestion ? String(suggestion).trim() : '',
    });
    await newContact.save();

    try {
      await sendContactEmail({
        name: newContact.name,
        email: newContact.email,
        subject: newContact.subject,
        message: newContact.message,
        suggestion: newContact.suggestion,
      });
    } catch (emailErr) {
      // Keep the saved message successful even if SMTP delivery fails transiently.
      console.error('Contact email notification failed:', emailErr.message);
    }

    return res
      .status(201)
      .json({ message: 'Thank you for contacting us! We will get back to you soon.' });
  } catch (error) {
    console.error('Error submitting contact form:', error);
    return res
      .status(500)
      .json({ message: 'Something went wrong. Please try again later.' });
  }
});

export default router;