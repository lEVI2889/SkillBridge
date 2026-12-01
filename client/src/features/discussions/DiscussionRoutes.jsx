import { useState, useEffect, useCallback } from "react";
import { Routes, Route } from "react-router-dom";
import {
  discussionApi,
  getStoredDevUserId,
  setStoredDevUserId,
} from "./api/discussionApi";
import DevRoleSwitcher from "./components/DevRoleSwitcher";
import DiscussionHubPage from "./pages/DiscussionHubPage";
import ThreadDetailPage from "./pages/ThreadDetailPage";

export default function DiscussionRoutes() {
  const [meta, setMeta] = useState({ courses: [], skills: [], mockUsers: [] });
  const [devUserId, setDevUserId] = useState(getStoredDevUserId);
  const [resetting, setResetting] = useState(false);

  const loadMeta = useCallback(async () => {
    try {
      const data = await discussionApi.getMeta();
      setMeta({
        courses: data.courses || [],
        skills: data.skills || [],
        mockUsers: data.mockUsers || [],
      });
    } catch (err) {
      console.error("Failed to load discussion metadata:", err);
    }
  }, []);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  const handleSwitchUser = (userId) => {
    setStoredDevUserId(userId);
    setDevUserId(userId);
  };

  const handleResetDemo = async () => {
    try {
      setResetting(true);
      await discussionApi.resetDemoData();
      window.location.reload();
    } finally {
      setResetting(false);
    }
  };

  const currentUser =
    meta.mockUsers.find((u) => u._id === devUserId) || meta.mockUsers[0] || null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <DevRoleSwitcher
        mockUsers={meta.mockUsers}
        currentUser={currentUser}
        onSwitchUser={handleSwitchUser}
        onResetDemo={handleResetDemo}
        resetting={resetting}
      />

      <Routes>
        <Route
          index
          element={<DiscussionHubPage meta={meta} currentUser={currentUser} />}
        />
        <Route
          path=":threadId"
          element={<ThreadDetailPage meta={meta} currentUser={currentUser} />}
        />
      </Routes>
    </div>
  );
}