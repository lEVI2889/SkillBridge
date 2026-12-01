// ============================================================
// FILE: main.jsx  (React entry point)
// PURPOSE: Mounts the React app into the HTML page
// ============================================================
// This is the VERY FIRST React file that runs.
// It finds the <div id="root"> in index.html and renders
// our <App /> component inside it.
// ============================================================

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';  // Import TailwindCSS styles

// createRoot: Creates a React "root" in the HTML element with id="root"
// .render(): Renders the <App /> component inside that root
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
