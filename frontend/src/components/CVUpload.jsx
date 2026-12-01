// ============================================================
// FILE: components/CVUpload.jsx
// PURPOSE: Drag-and-drop file upload component for CV files
// ============================================================
// HOW IT WORKS:
// 1. User drags a file or clicks to browse
// 2. We validate it's a PDF or DOCX
// 3. We send it to the backend via a POST request (FormData)
// 4. Backend extracts the text and saves it to MongoDB
// 5. We notify the parent component to refresh the CV list
//
// KEY CONCEPTS:
// - FormData: A special object for sending files over HTTP
// - useState: React hook to store component data (state)
// - axios: Library for making HTTP requests to the backend
// ============================================================

import React, { useState } from 'react';
import axios from 'axios';
import { HiCloudUpload, HiX, HiCheckCircle } from 'react-icons/hi';

// --- API base URL (our backend server) ---
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:1163/api/cv';

function CVUpload({ onUploadSuccess }) {
  // --- State Variables ---
  // useState returns [currentValue, setterFunction]
  const [file, setFile] = useState(null);           // The selected file
  const [fileName, setFileName] = useState('');      // Custom display name
  const [targetRole, setTargetRole] = useState('');  // Target job role
  const [uploading, setUploading] = useState(false); // Is upload in progress?
  const [dragActive, setDragActive] = useState(false); // Is user dragging over?
  const [message, setMessage] = useState(null);      // Success/error message

  // --- Handle file selection (via click) ---
  const handleFileChange = (e) => {
    const selected = e.target.files[0];  // Get the first selected file
    if (selected) {
      setFile(selected);
      // Auto-fill the display name from the filename (without extension)
      if (!fileName) {
        setFileName(selected.name.replace(/\.(pdf|docx)$/i, ''));
      }
    }
  };

  // --- Handle drag events ---
  const handleDrag = (e) => {
    e.preventDefault();     // Prevent browser from opening the file
    e.stopPropagation();    // Prevent event from bubbling up
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);  // Highlight the drop zone
    } else if (e.type === 'dragleave') {
      setDragActive(false); // Remove highlight
    }
  };

  // --- Handle file drop ---
  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const dropped = e.dataTransfer.files[0];
    if (dropped) {
      // Validate file type
      const ext = dropped.name.split('.').pop().toLowerCase();
      if (ext === 'pdf' || ext === 'docx') {
        setFile(dropped);
        if (!fileName) {
          setFileName(dropped.name.replace(/\.(pdf|docx)$/i, ''));
        }
      } else {
        setMessage({ type: 'error', text: 'Only PDF and DOCX files are allowed!' });
      }
    }
  };

  // --- Handle Upload Submit ---
  const handleUpload = async () => {
    if (!file) {
      setMessage({ type: 'error', text: 'Please select a file first.' });
      return;
    }

    setUploading(true);
    setMessage(null);

    try {
      // --- Create FormData ---
      // FormData is used to send files over HTTP (can't use JSON for files)
      const formData = new FormData();
      formData.append('cvFile', file);                       // The file itself
      formData.append('fileName', fileName || file.name);    // Display name
      formData.append('targetRole', targetRole);             // Target role

      // --- Send POST request to backend ---
      const response = await axios.post(`${API_URL}/upload`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      // --- Success! ---
      setMessage({ type: 'success', text: response.data.message });
      setFile(null);
      setFileName('');
      setTargetRole('');
      const inputEl = document.getElementById('cv-file-input');
      if (inputEl) inputEl.value = '';

      // Tell the parent component to refresh the CV list & select the new CV
      if (onUploadSuccess) onUploadSuccess(response.data.data);

    } catch (error) {
      // --- Error handling ---
      const errorMsg = error.response?.data?.message || 'Upload failed. Please try again.';
      setMessage({ type: 'error', text: errorMsg });
    } finally {
      setUploading(false);  // Stop loading spinner regardless of success/failure
    }
  };

  // --- Clear selected file ---
  const clearFile = () => {
    setFile(null);
    setFileName('');
    setMessage(null);
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
      <h2 className="text-lg font-semibold text-slate-800 mb-4">📤 Upload New CV</h2>

      {/* ===== Drag & Drop Zone ===== */}
      <div
        className={`border-2 border-dashed rounded-lg p-8 text-center transition-all cursor-pointer
          ${dragActive
            ? 'border-primary-500 bg-primary-50'                // Dragging over
            : file
              ? 'border-green-400 bg-green-50'                  // File selected
              : 'border-slate-300 hover:border-primary-400 hover:bg-slate-50'  // Default
          }`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => document.getElementById('cv-file-input').click()}
      >
        {file ? (
          // --- File Selected View ---
          <div className="flex items-center justify-center gap-3">
            <HiCheckCircle className="w-8 h-8 text-green-500" />
            <div className="text-left">
              <p className="font-medium text-slate-700">{file.name}</p>
              <p className="text-sm text-slate-500">
                {(file.size / 1024).toFixed(1)} KB — Ready to upload
              </p>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); clearFile(); }}
              className="ml-4 p-1 rounded-full hover:bg-red-100 text-red-500"
            >
              <HiX className="w-5 h-5" />
            </button>
          </div>
        ) : (
          // --- Empty Drop Zone View ---
          <>
            <HiCloudUpload className="w-12 h-12 text-slate-400 mx-auto mb-3" />
            <p className="text-slate-600 font-medium">
              Drag and drop your CV here, or click to browse
            </p>
            <p className="text-sm text-slate-400 mt-1">
              Supports PDF and DOCX files (max 5MB)
            </p>
          </>
        )}

        {/* Hidden file input */}
        <input
          id="cv-file-input"
          type="file"
          accept=".pdf,.docx"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {/* ===== Optional Fields ===== */}
      {file && (
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Display Name */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="e.g., My Frontend Developer CV"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none text-sm"
            />
          </div>

          {/* Target Role */}
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Target Job Role (optional)
            </label>
            <input
              type="text"
              list="cv-upload-role-options"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="e.g., Junior Frontend Developer"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none text-sm"
            />
            <datalist id="cv-upload-role-options">
              <option value="Junior Frontend Developer" />
              <option value="Full Stack Developer" />
              <option value="Backend Developer" />
              <option value="Data Analyst" />
              <option value="Software Engineer" />
              <option value="UI/UX Designer" />
            </datalist>
          </div>
        </div>
      )}

      {/* ===== Upload Button ===== */}
      {file && (
        <button
          onClick={handleUpload}
          disabled={uploading}
          className={`mt-4 w-full py-2.5 rounded-lg font-medium text-white transition-all
            ${uploading
              ? 'bg-slate-400 cursor-not-allowed'
              : 'bg-primary-600 hover:bg-primary-700 active:scale-[0.99]'
            }`}
        >
          {uploading ? '⏳ Uploading & Extracting Text...' : '🚀 Upload CV'}
        </button>
      )}

      {/* ===== Status Message ===== */}
      {message && (
        <div className={`mt-3 p-3 rounded-lg text-sm font-medium
          ${message.type === 'success'
            ? 'bg-green-50 text-green-700 border border-green-200'
            : 'bg-red-50 text-red-700 border border-red-200'
          }`}>
          {message.text}
        </div>
      )}
    </div>
  );
}

export default CVUpload;
