// ============================================================
// FILE: components/CVDetail.jsx
// PURPOSE: View full details of a selected CV, choose target job
//          role, manage its skill tags, and inspect extracted text
// ============================================================
// HOW IT WORKS:
// 1. Receives the full CV object (including extractedText) from CVManager
// 2. Allows choosing or typing a Target Job Role (PUT /api/cv/:id/target-role)
// 3. Embeds <SkillTagManager /> to add/edit/remove skills
// 4. Shows the raw text extracted from the PDF/DOCX file
// 5. Provides a link to open/download the original uploaded file
// ============================================================

import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  HiDocumentText,
  HiExternalLink,
  HiClipboardCopy,
  HiCheck,
  HiBriefcase,
  HiStar,
} from 'react-icons/hi';
import SkillTagManager from './SkillTagManager';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:1163/api/cv';
const BACKEND_ORIGIN = API_URL.replace(/\/api\/cv\/?$/, '');

const PRESET_ROLES = [
  'Junior Frontend Developer',
  'Full Stack Developer',
  'Backend Developer',
  'Software Engineer',
  'Data Analyst',
  'UI/UX Designer',
  'QA Engineer',
  'DevOps Engineer',
];

function CVDetail({ cv, loading, onCVUpdated, onSetActive }) {
  const [targetRole, setTargetRole] = useState('');
  const [savingRole, setSavingRole] = useState(false);
  const [roleSavedMsg, setRoleSavedMsg] = useState('');
  const [copied, setCopied] = useState(false);

  // Sync local targetRole input whenever a different CV is selected
  useEffect(() => {
    if (cv) {
      setTargetRole(cv.targetRole || '');
      setRoleSavedMsg('');
    }
  }, [cv?._id, cv?.targetRole]);

  // ===== Loading State =====
  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center">
        <div className="animate-pulse space-y-4">
          <div className="h-5 bg-slate-200 rounded w-1/2 mx-auto" />
          <div className="h-4 bg-slate-100 rounded w-3/4 mx-auto" />
          <div className="h-32 bg-slate-100 rounded" />
        </div>
        <p className="text-sm text-slate-400 mt-4">Loading CV details...</p>
      </div>
    );
  }

  // ===== Empty Selection State =====
  if (!cv) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-10 text-center">
        <HiDocumentText className="w-12 h-12 text-slate-300 mx-auto mb-3" />
        <h3 className="text-base font-medium text-slate-600">Select a CV to inspect</h3>
        <p className="text-sm text-slate-400 mt-1">
          Click on any CV card (or the eye icon) to view extracted text, set a target job role, and manage skill tags.
        </p>
      </div>
    );
  }

  // ===== Save Target Job Role =====
  const handleSaveRole = async (roleValue) => {
    const roleToSave = typeof roleValue === 'string' ? roleValue : targetRole;
    setSavingRole(true);
    setRoleSavedMsg('');
    try {
      const res = await axios.put(`${API_URL}/${cv._id}/target-role`, {
        targetRole: roleToSave,
      });
      setRoleSavedMsg('Target role saved!');
      setTimeout(() => setRoleSavedMsg(''), 2500);
      if (onCVUpdated) onCVUpdated(res.data.data);
    } catch (error) {
      alert('Failed to update target role: ' + (error.response?.data?.message || error.message));
    } finally {
      setSavingRole(false);
    }
  };

  // ===== Copy Extracted Text =====
  const handleCopyText = () => {
    if (!cv.extractedText) return;
    navigator.clipboard.writeText(cv.extractedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Build URL to view the uploaded PDF/DOCX stored in /uploads
  const storedName =
    cv.storedFileName || (cv.filePath ? cv.filePath.split(/[/\\]/).pop() : '');
  const fileUrl = storedName ? `${BACKEND_ORIGIN}/uploads/${encodeURIComponent(storedName)}` : null;

  const wordCount = cv.extractedText
    ? cv.extractedText.trim().split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 space-y-5">
      {/* ===== CV Header ===== */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-slate-800">{cv.fileName}</h2>
            <span className="px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-600">
              v{cv.version}
            </span>
            {cv.isActive ? (
              <span className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-primary-100 text-primary-700 inline-flex items-center gap-1">
                <HiStar className="w-3.5 h-3.5 text-amber-500" /> Active CV
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onSetActive && onSetActive(cv._id)}
                className="px-2.5 py-0.5 text-xs font-medium rounded-full border border-slate-300 text-slate-600 hover:border-amber-400 hover:text-amber-600 transition-colors"
              >
                Set as Active
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Original file: {cv.originalName} ({cv.fileType?.toUpperCase()})
          </p>
        </div>

        {fileUrl && (
          <a
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 transition-colors"
          >
            <HiExternalLink className="w-4 h-4" />
            Open File
          </a>
        )}
      </div>

      {/* ===== Target Job Role Selector ===== */}
      <div className="border-t border-slate-200 pt-4">
        <label className="text-sm font-semibold text-slate-800 flex items-center gap-1.5 mb-2">
          <HiBriefcase className="w-4 h-4 text-primary-600" />
          Target Job Role
        </label>

        {/* Preset Role Pills */}
        <div className="flex flex-wrap gap-1.5 mb-2.5">
          {PRESET_ROLES.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => {
                setTargetRole(role);
                handleSaveRole(role);
              }}
              className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                targetRole === role
                  ? 'bg-primary-600 text-white border-primary-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-primary-400'
              }`}
            >
              {role}
            </button>
          ))}
        </div>

        {/* Custom Role Input + Save */}
        <div className="flex gap-2">
          <input
            type="text"
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            placeholder="Or type a custom target role..."
            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
          />
          <button
            type="button"
            disabled={savingRole}
            onClick={() => handleSaveRole()}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-slate-800 hover:bg-slate-900 disabled:bg-slate-400 text-white transition-colors"
          >
            {savingRole ? 'Saving...' : 'Save Role'}
          </button>
        </div>
        {roleSavedMsg && (
          <p className="text-xs text-emerald-600 font-medium mt-1.5">{roleSavedMsg}</p>
        )}
      </div>

      {/* ===== Skill Tag Manager ===== */}
      <SkillTagManager cv={cv} onCVUpdated={onCVUpdated} />

      {/* ===== Extracted Text Preview ===== */}
      <div className="border-t border-slate-200 pt-5">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">
              📄 Extracted CV Text
            </h3>
            <p className="text-xs text-slate-400">
              {wordCount} words extracted from {cv.fileType?.toUpperCase()}
            </p>
          </div>
          {cv.extractedText && (
            <button
              type="button"
              onClick={handleCopyText}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <HiCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <HiClipboardCopy className="w-3.5 h-3.5" />
                  Copy Text
                </>
              )}
            </button>
          )}
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 max-h-72 overflow-y-auto">
          {cv.extractedText && cv.extractedText.trim() !== '' ? (
            <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 leading-relaxed">
              {cv.extractedText}
            </pre>
          ) : (
            <p className="text-xs text-slate-400 italic">
              No text could be extracted from this file (it may be an image-only scan).
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default CVDetail;
