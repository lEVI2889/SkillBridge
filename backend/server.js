// ============================================================
// FILE: server.js  (Main entry point)
// PURPOSE: Start the Express server and connect to MongoDB
// ============================================================
// HOW IT WORKS:
// This is the FIRST file that runs when you start the backend.
// It does 4 things:
//   1. Loads environment variables from .env
//   2. Connects to MongoDB
//   3. Sets up middleware (CORS, JSON parsing, file serving)
//   4. Registers routes and starts listening on port 1163
//
// TO RUN: Open terminal in /backend folder and type:
//         node server.js
// ============================================================

// --- Step 1: Load Environment Variables ---
// dotenv reads the .env file and puts its values into process.env
// MUST be called BEFORE anything that uses process.env
require('dotenv').config();

const express = require('express');   // Web framework
const cors = require('cors');         // Cross-Origin Resource Sharing
const path = require('path');         // File path utilities
const mongoose = require('mongoose'); // Database state inspection
const { connectDB } = require('./config/db');  // Shared database connection helper

// --- Step 2: Create the Express App ---
const app = express();

// --- Step 3: Set Up Middleware ---
// Middleware runs on EVERY request before it reaches a route.

// CORS: Allows the React frontend (port 5173/5174) to talk to this backend (port 1163)
// Without CORS, the browser would block requests between different ports
app.use(cors({
  origin: [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5174',
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
  ],
  credentials: true,
}));

// express.json(): Parses incoming JSON request bodies
// Without this, req.body would be undefined when you send JSON data
app.use(express.json());

// express.urlencoded(): Parses form data (like file uploads with text fields)
app.use(express.urlencoded({ extended: true }));

// Serve uploaded files as static files
// This means you can access uploaded files at: http://localhost:1163/uploads/filename.pdf
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// --- Step 5: Register Routes ---
// All CV-related routes are prefixed with /api/cv
// So route "/upload" becomes "/api/cv/upload"
app.use('/api/cv', require('./routes/cvRoutes'));

// --- Root Route (Health Check) ---
// A simple route to check if the server is running
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'SkillBridge Backend Server is running!',
    database: mongoose.connection.readyState === 1 ? 'Connected' : 'Disconnected',
    developer: 'Naim Ahmed Rafi (23201163)',
    module: 'Module 1 — CV Upload & Skill Tag Manager',
    endpoints: {
      uploadCV: 'POST /api/cv/upload',
      getAllCVs: 'GET /api/cv',
      getCVById: 'GET /api/cv/:id',
      renameCV: 'PUT /api/cv/:id/rename',
      replaceCV: 'PUT /api/cv/:id/replace',
      deleteCV: 'DELETE /api/cv/:id',
      setActive: 'PUT /api/cv/:id/set-active',
      setTargetRole: 'PUT /api/cv/:id/target-role',
      addSkill: 'POST /api/cv/:id/skills',
      editSkill: 'PUT /api/cv/:id/skills/:skillId',
      deleteSkill: 'DELETE /api/cv/:id/skills/:skillId',
    },
  });
});

// --- Step 6: Global Error Handler ---
// Catches errors that weren't handled in controllers (e.g., Multer errors)
app.use((err, req, res, next) => {
  console.error('🔥 Global Error:', err.message);

  // Handle Multer file size limit error
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      success: false,
      message: 'File is too large. Maximum size is 5MB.',
    });
  }

  // Handle Multer file type error
  if (err.message === 'Only PDF and DOCX files are allowed!') {
    return res.status(400).json({
      success: false,
      message: err.message,
    });
  }

  // Handle any other unhandled errors
  res.status(500).json({
    success: false,
    message: 'An unexpected error occurred.',
    error: err.message,
  });
});

// --- Step 7: Connect Database, Then Start the Server ---
const PORT = process.env.PORT || 1163;

const startServer = async () => {
  try {
    const conn = await connectDB();
    console.log(`✅ MongoDB Connected: ${conn.host}`);
  } catch (error) {
    console.error(`❌ MongoDB Connection Error: ${error.message}`);
    console.error('');
    console.error('💡 HOW TO FIX THIS:');
    console.error('   1. Open backend/.env and paste your MongoDB Atlas connection string into MONGODB_URI=');
    console.error('   2. Or set USE_IN_MEMORY_DB=true for isolated local dev/testing.');
    console.error('');
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log('');
    console.log('============================================================');
    console.log('  SkillBridge Backend Server — CSE471 Module 1');
    console.log('  Developer : Naim Ahmed Rafi');
    console.log('  Student ID: 23201163');
    console.log(`  Server Port: ${PORT} (Last 4 digits of Student ID)`);
    console.log('============================================================');
    console.log('');
    console.log(`🚀 Server running at: http://localhost:${PORT}`);
    console.log(`📋 API endpoints at:  http://localhost:${PORT}/api/cv`);
    console.log('');
  });
};

startServer();
