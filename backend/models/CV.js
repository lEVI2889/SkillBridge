// ============================================================
// FILE: models/CV.js
// PURPOSE: Define the shape (schema) of a CV document in MongoDB
// ============================================================
// HOW IT WORKS:
// Think of a "schema" like a blueprint for a house — it defines
// what fields each CV document will have and what type of data
// each field can hold (string, number, boolean, etc.)
//
// MongoDB stores data as "documents" (like JSON objects) inside
// "collections" (like folders). This schema tells Mongoose
// exactly what a CV document should look like.
// ============================================================

const mongoose = require('mongoose');

// --- Skill Sub-Schema ---
// Each CV can have multiple skills. This defines what ONE skill looks like.
// Example: { name: "JavaScript", level: "Intermediate" }
const skillSchema = new mongoose.Schema({
  name: {
    type: String,       // Skill name is text (e.g., "React", "Python")
    required: true,     // This field is mandatory — can't save without it
    trim: true,         // Removes extra spaces from start/end
  },
  level: {
    type: String,
    enum: ['Beginner', 'Intermediate', 'Advanced'],  // Only these 3 values allowed
    default: 'Beginner',  // If not specified, defaults to "Beginner"
  },
});

// --- Main CV Schema ---
// This defines what a complete CV document looks like in the database
const cvSchema = new mongoose.Schema(
  {
    // ----- Basic Info -----
    userId: {
      type: String,
      required: true,
      default: 'user_naim',  // Hardcoded for now; will be dynamic with auth later
    },

    fileName: {
      type: String,       // Display name shown in the UI (e.g., "My Frontend CV")
      required: true,
      trim: true,
    },

    originalName: {
      type: String,       // Original uploaded filename (e.g., "resume_v2.pdf")
      required: true,
    },

    // ----- File Storage -----
    filePath: {
      type: String,       // Full disk path on the server (used for reading/deleting)
      required: true,
    },

    storedFileName: {
      type: String,       // Unique saved filename in uploads/ (used for /uploads/<name> URL)
      required: true,
    },

    fileType: {
      type: String,
      enum: ['pdf', 'docx'],  // Only PDF and DOCX files are allowed
      required: true,
    },

    fileSize: {
      type: Number,       // File size in bytes (used for display)
    },

    // ----- Extracted Content -----
    extractedText: {
      type: String,       // The text content extracted from the PDF/DOCX
      default: '',        // Empty string if extraction hasn't happened yet
    },

    // ----- CV Management -----
    isActive: {
      type: Boolean,      // Is this the currently active CV version?
      default: false,     // Only ONE cv should be active at a time
    },

    targetRole: {
      type: String,       // What job role this CV targets (e.g., "Frontend Developer")
      default: '',
      trim: true,
    },

    // ----- Skills Array -----
    // An array of skill objects, each following the skillSchema above
    skills: [skillSchema],

    // ----- Version Tracking -----
    version: {
      type: Number,       // Version number (1, 2, 3, ...)
      default: 1,
    },
  },
  {
    // --- Schema Options ---
    timestamps: true,
    // "timestamps: true" automatically adds two fields:
    //   - createdAt: when the document was first created
    //   - updatedAt: when the document was last modified
    // Mongoose handles these automatically — we don't need to set them manually!
  }
);

// --- Create and Export the Model ---
// mongoose.model('CV', cvSchema) does two things:
// 1. Creates a "CV" model based on our schema
// 2. MongoDB will store these in a collection called "cvs" (lowercase + plural)
module.exports = mongoose.model('CV', cvSchema);
