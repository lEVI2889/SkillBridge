import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import DiscussionRoutes from "./features/discussions/DiscussionRoutes";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/discussions" replace />} />
        <Route path="/discussions/*" element={<DiscussionRoutes />} />
      </Routes>
    </BrowserRouter>
  );
}