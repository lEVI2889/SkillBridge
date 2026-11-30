import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import RecruiterJobsPage from './pages/RecruiterJobsPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/recruiter/jobs" element={<RecruiterJobsPage />} />
        <Route path="*" element={<Navigate to="/recruiter/jobs" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
