// ============================================================
// FILE: components/CVList.jsx
// PURPOSE: Display all uploaded CVs in a card-based list
// ============================================================
// HOW IT WORKS:
// 1. Receives the list of CVs from the parent component (via props)
// 2. Displays each CV as a card with its name, type, version, etc.
// 3. Provides action buttons: Rename, Delete, Set Active, Replace
// 4. When an action is performed, it calls the backend API
//    and notifies the parent to refresh the list
//
// KEY CONCEPTS:
// - Props: Data passed from parent to child component
// - Conditional rendering: Show different UI based on state
// - map(): Loop through an array and render one card per item
// ============================================================

import React, { useState } from 'react';
import axios from 'axios';
import {
  HiStar,
  HiOutlineStar,
  HiPencil,
  HiTrash,
  HiRefresh,
  HiEye,
  HiDocumentText,
  HiCheck,
  HiX,
} from 'react-icons/hi';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:1163/api/cv';

function CVList({ cvs, selectedId, onRefresh, onSelectCV }) {
  // --- State for inline rename ---
  const [renamingId, setRenamingId] = useState(null);    // Which CV is being renamed
  const [newName, setNewName] = useState('');              // The new name being typed
  const [replacingId, setReplacingId] = useState(null);   // Which CV is being replaced

  // ===== ACTION: Rename a CV =====
  const handleRename = async (id) => {
    if (!newName.trim()) return;
    try {
      await axios.put(`${API_URL}/${id}/rename`, { fileName: newName });
      setRenamingId(null);  // Exit rename mode
      setNewName('');
      onRefresh();          // Refresh the list
    } catch (error) {
      alert('Failed to rename CV: ' + (error.response?.data?.message || error.message));
    }
  };

  // ===== ACTION: Delete a CV =====
  const handleDelete = async (id, name) => {
    // window.confirm shows a yes/no dialog before deleting
    if (!window.confirm(`Are you sure you want to delete "${name}"?`)) return;
    try {
      await axios.delete(`${API_URL}/${id}`);
      onRefresh();
    } catch (error) {
      alert('Failed to delete CV: ' + (error.response?.data?.message || error.message));
    }
  };

  // ===== ACTION: Set as Active CV =====
  const handleSetActive = async (id) => {
    try {
      await axios.put(`${API_URL}/${id}/set-active`);
      onRefresh();
    } catch (error) {
      alert('Failed to set active CV: ' + (error.response?.data?.message || error.message));
    }
  };

  // ===== ACTION: Replace CV File =====
  const handleReplace = async (id, e) => {
    const file = e.target.files[0];
    e.target.value = ''; // Reset input so the same file can be selected again later
    if (!file) return;
    setReplacingId(id);
    try {
      const formData = new FormData();
      formData.append('cvFile', file);
      await axios.put(`${API_URL}/${id}/replace`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      onRefresh();
    } catch (error) {
      alert('Failed to replace CV: ' + (error.response?.data?.message || error.message));
    } finally {
      setReplacingId(null);
    }
  };

  // --- Helper: Format file size ---
  const formatSize = (bytes) => {
    if (!bytes) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  };

  // --- Helper: Format date ---
  const formatDate = (dateStr) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  };

  // ===== EMPTY STATE =====
  if (!cvs || cvs.length === 0) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-12 text-center">
        <HiDocumentText className="w-16 h-16 text-slate-300 mx-auto mb-4" />
        <h3 className="text-lg font-medium text-slate-500">No CVs uploaded yet</h3>
        <p className="text-sm text-slate-400 mt-1">
          Upload your first CV using the form above to get started!
        </p>
      </div>
    );
  }

  // ===== RENDER CV CARDS =====
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold text-slate-800">
        📋 My CVs ({cvs.length})
      </h2>

      {cvs.map((cv) => {
        const isSelected = selectedId === cv._id;
        return (
        <div
          key={cv._id}
          onClick={() => renamingId !== cv._id && onSelectCV(cv._id)}
          className={`bg-white rounded-xl shadow-sm border p-4 transition-all hover:shadow-md cursor-pointer
            ${isSelected
              ? 'border-primary-500 ring-2 ring-primary-100'
              : cv.isActive
                ? 'border-primary-300 ring-1 ring-primary-100'
                : 'border-slate-200'
            }`}
        >
          <div className="flex items-start justify-between">
            {/* --- Left side: CV info --- */}
            <div className="flex items-start gap-3 flex-1">
              {/* File type badge */}
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold text-xs
                ${cv.fileType === 'pdf' ? 'bg-red-500' : 'bg-blue-500'}`}>
                {cv.fileType?.toUpperCase()}
              </div>

              <div className="flex-1 min-w-0">
                {/* --- Rename Mode --- */}
                {renamingId === cv._id ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleRename(cv._id)}
                      className="flex-1 px-2 py-1 border border-primary-400 rounded text-sm focus:ring-2 focus:ring-primary-500 outline-none"
                      autoFocus
                    />
                    <button
                      onClick={() => handleRename(cv._id)}
                      className="p-1 text-green-600 hover:bg-green-50 rounded"
                    >
                      <HiCheck className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => { setRenamingId(null); setNewName(''); }}
                      className="p-1 text-red-500 hover:bg-red-50 rounded"
                    >
                      <HiX className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  // --- Normal Display ---
                  <div>
                    <h3 className="font-medium text-slate-800 truncate">
                      {cv.fileName}
                      {cv.isActive && (
                        <span className="ml-2 px-2 py-0.5 text-xs bg-primary-100 text-primary-700 rounded-full font-medium">
                          ★ Active
                        </span>
                      )}
                    </h3>
                    <div className="flex items-center gap-3 mt-1 text-xs text-slate-400">
                      <span>v{cv.version}</span>
                      <span>•</span>
                      <span>{formatSize(cv.fileSize)}</span>
                      <span>•</span>
                      <span>{formatDate(cv.updatedAt)}</span>
                      {cv.targetRole && (
                        <>
                          <span>•</span>
                          <span className="text-primary-500">🎯 {cv.targetRole}</span>
                        </>
                      )}
                    </div>
                    {/* Skills count */}
                    {cv.skills && cv.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {cv.skills.slice(0, 5).map((s) => (
                          <span key={s._id} className="px-2 py-0.5 text-xs bg-slate-100 text-slate-600 rounded-full">
                            {s.name}
                          </span>
                        ))}
                        {cv.skills.length > 5 && (
                          <span className="px-2 py-0.5 text-xs bg-slate-100 text-slate-500 rounded-full">
                            +{cv.skills.length - 5} more
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* --- Right side: Action buttons --- */}
            <div className="flex items-center gap-1 ml-4" onClick={(e) => e.stopPropagation()}>
              {/* View Details */}
              <button
                onClick={() => onSelectCV(cv._id)}
                className="p-2 text-slate-500 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
                title="View Details"
              >
                <HiEye className="w-4 h-4" />
              </button>

              {/* Set Active / Already Active */}
              <button
                onClick={() => handleSetActive(cv._id)}
                className={`p-2 rounded-lg transition-colors ${
                  cv.isActive
                    ? 'text-amber-500 bg-amber-50'
                    : 'text-slate-400 hover:text-amber-500 hover:bg-amber-50'
                }`}
                title={cv.isActive ? 'Currently Active' : 'Set as Active'}
              >
                {cv.isActive ? <HiStar className="w-4 h-4" /> : <HiOutlineStar className="w-4 h-4" />}
              </button>

              {/* Rename */}
              <button
                onClick={() => { setRenamingId(cv._id); setNewName(cv.fileName); }}
                className="p-2 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                title="Rename"
              >
                <HiPencil className="w-4 h-4" />
              </button>

              {/* Replace File */}
              <label
                className="p-2 text-slate-500 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors cursor-pointer"
                title="Replace File"
              >
                <HiRefresh className={`w-4 h-4 ${replacingId === cv._id ? 'animate-spin text-green-600' : ''}`} />
                <input
                  type="file"
                  accept=".pdf,.docx"
                  className="hidden"
                  disabled={replacingId === cv._id}
                  onChange={(e) => handleReplace(cv._id, e)}
                />
              </label>

              {/* Delete */}
              <button
                onClick={() => handleDelete(cv._id, cv.fileName)}
                className="p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                title="Delete"
              >
                <HiTrash className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
        );
      })}
    </div>
  );
}

export default CVList;
