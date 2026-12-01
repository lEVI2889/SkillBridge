// ============================================================
// FILE: pages/CVManager.jsx
// PURPOSE: Main page for Module 1 (CV Upload, Versions, Skills)
// ============================================================
// HOW IT WORKS:
// 1. Loads all uploaded CVs from the backend when the page opens (useEffect)
// 2. Automatically fetches the Active CV's full details (including extractedText)
// 3. Connects 3 child components together:
//      - <CVUpload /> : Upload new PDF/DOCX
//      - <CVList />   : View, rename, replace, delete, set active
//      - <CVDetail /> : Choose target job role, manage skills, read extracted text
// ============================================================

import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { HiDocumentText, HiStar, HiTag, HiExclamationCircle } from 'react-icons/hi';
import CVUpload from '../components/CVUpload';
import CVList from '../components/CVList';
import CVDetail from '../components/CVDetail';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:1163/api/cv';

function CVManager() {
  const [cvs, setCvs] = useState([]);
  const [selectedCV, setSelectedCV] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState(null);

  // ===== Fetch full details (including extractedText) for a specific CV =====
  const fetchCVDetail = useCallback(async (id) => {
    if (!id) {
      setSelectedCV(null);
      return;
    }
    setLoadingDetail(true);
    try {
      const res = await axios.get(`${API_URL}/${id}`);
      setSelectedCV(res.data.data);
    } catch (err) {
      console.error('Failed to load CV details:', err);
      setSelectedCV(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  // ===== Fetch all CVs for the user =====
  const fetchCVs = useCallback(
    async (preferredId = null) => {
      setError(null);
      try {
        const res = await axios.get(API_URL);
        const list = res.data.data || [];
        setCvs(list);

        if (list.length === 0) {
          setSelectedCV(null);
          return;
        }

        // Keep viewing preferredId, currently selected CV, active CV, or first CV
        const targetId =
          preferredId ||
          (selectedCV && list.some((c) => c._id === selectedCV._id) ? selectedCV._id : null) ||
          list.find((c) => c.isActive)?._id ||
          list[0]._id;

        await fetchCVDetail(targetId);
      } catch (err) {
        console.error('Failed to fetch CVs:', err);
        setError(
          'Cannot connect to the backend server at http://localhost:1163. Please make sure the backend server is running.'
        );
      } finally {
        setLoadingList(false);
      }
    },
    [fetchCVDetail, selectedCV?._id]
  );

  // Run once when the page mounts
  useEffect(() => {
    fetchCVs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Called when CVDetail / SkillTagManager updates the selected CV
  const handleCVUpdated = (updatedCV) => {
    setSelectedCV(updatedCV);
    // Also update that item inside the summary list so skill badges/roles stay in sync
    setCvs((prev) =>
      prev.map((item) => (item._id === updatedCV._id ? { ...item, ...updatedCV } : item))
    );
  };

  // Called when clicking "Set as Active" inside CVDetail
  const handleSetActiveFromDetail = async (id) => {
    try {
      await axios.put(`${API_URL}/${id}/set-active`);
      await fetchCVs(id);
    } catch (err) {
      alert('Failed to set active CV: ' + (err.response?.data?.message || err.message));
    }
  };

  // Summary stats for the top bar
  const activeCV = cvs.find((c) => c.isActive);
  const totalSkillsOnActive = activeCV?.skills?.length || 0;

  return (
    <div className="space-y-6">
      {/* ========== PAGE HEADER & QUICK STATS ========== */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">
            CV & Skill Tag Manager
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Upload your resume (PDF/DOCX), extract text automatically, manage versions, and tag your skills.
          </p>
        </div>

        {/* Mini Stats Cards */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <HiDocumentText className="w-4 h-4 text-primary-500" />
              Total CVs
            </div>
            <p className="text-lg font-bold text-slate-800 mt-0.5">{cvs.length}</p>
          </div>

          <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <HiStar className="w-4 h-4 text-amber-500" />
              Active CV
            </div>
            <p className="text-sm font-semibold text-slate-800 mt-1 truncate max-w-[110px]">
              {activeCV ? activeCV.fileName : 'None'}
            </p>
          </div>

          <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <HiTag className="w-4 h-4 text-emerald-500" />
              Active Skills
            </div>
            <p className="text-lg font-bold text-slate-800 mt-0.5">{totalSkillsOnActive}</p>
          </div>
        </div>
      </div>

      {/* ========== BACKEND CONNECTION ERROR BANNER ========== */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3">
          <HiExclamationCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div className="text-sm text-red-700">
            <p className="font-semibold">Backend Not Reachable</p>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* ========== MAIN TWO-COLUMN RESPONSIVE GRID ========== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Upload + CV Version List */}
        <div className="lg:col-span-6 space-y-6">
          <CVUpload
            onUploadSuccess={(createdCV) => fetchCVs(createdCV?._id || null)}
          />

          {loadingList ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-400">
              Loading your CVs...
            </div>
          ) : (
            <CVList
              cvs={cvs}
              selectedId={selectedCV?._id}
              onRefresh={() => fetchCVs()}
              onSelectCV={(id) => fetchCVDetail(id)}
            />
          )}
        </div>

        {/* Right Column: Selected CV Details, Target Role, Skills & Extracted Text */}
        <div className="lg:col-span-6 lg:sticky lg:top-6">
          <CVDetail
            cv={selectedCV}
            loading={loadingDetail}
            onCVUpdated={handleCVUpdated}
            onSetActive={handleSetActiveFromDetail}
          />
        </div>
      </div>
    </div>
  );
}

export default CVManager;
