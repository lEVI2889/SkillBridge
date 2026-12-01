// ============================================================
// FILE: App.jsx
// PURPOSE: Main application component with routing
// ============================================================
// This is the "root" component — everything else is nested inside it.
// It sets up the navigation bar and page routing.
// ============================================================

import React from 'react';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { HiDocumentText } from 'react-icons/hi';
import CVManager from './pages/CVManager';

function App() {
  return (
    // BrowserRouter enables client-side routing (page navigation without reload)
    <BrowserRouter>
      <div className="min-h-screen bg-slate-50">

        {/* ========== NAVIGATION BAR ========== */}
        <nav className="bg-white shadow-sm border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-16">

              {/* Logo / Brand */}
              <Link to="/" className="flex items-center gap-2">
                <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center">
                  <span className="text-white font-bold text-sm">SB</span>
                </div>
                <span className="text-xl font-bold text-slate-800">
                  Skill<span className="text-primary-600">Bridge</span>
                </span>
              </Link>

              {/* Nav Links */}
              <div className="flex items-center gap-6">
                <Link
                  to="/"
                  className="flex items-center gap-1 text-slate-600 hover:text-primary-600 transition-colors font-medium"
                >
                  <HiDocumentText className="w-5 h-5" />
                  My CVs
                </Link>

                {/* Placeholder for future modules */}
                <span className="text-slate-300 text-sm">|</span>
                <span className="text-slate-400 text-sm">
                  More features coming in Module 2 & 3
                </span>
              </div>

              {/* User Badge */}
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-primary-100 rounded-full flex items-center justify-center">
                  <span className="text-primary-600 font-semibold text-sm">NR</span>
                </div>
                <span className="text-sm font-medium text-slate-700">Naim Rafi</span>
              </div>

            </div>
          </div>
        </nav>

        {/* ========== PAGE CONTENT ========== */}
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Routes>
            {/* Route: "/" → CVManager page */}
            <Route path="/" element={<CVManager />} />
          </Routes>
        </main>

        {/* ========== FOOTER ========== */}
        <footer className="text-center py-4 text-slate-400 text-sm border-t border-slate-200 mt-8">
          SkillBridge — CSE471 Lab Project | Naim Ahmed Rafi (23201163) | Group 04, Section 06
        </footer>

      </div>
    </BrowserRouter>
  );
}

export default App;
