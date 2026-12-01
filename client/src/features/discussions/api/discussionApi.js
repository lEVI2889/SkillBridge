const API_BASE =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api/discussions";
const USE_MOCK_AUTH = import.meta.env.VITE_USE_MOCK_AUTH === "true";

const STORAGE_KEY = "discussion_dev_user_id";

export const getStoredDevUserId = () => {
  return localStorage.getItem(STORAGE_KEY) || "660000000000000000000101";
};

export const setStoredDevUserId = (userId) => {
  localStorage.setItem(STORAGE_KEY, userId);
};

async function request(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (USE_MOCK_AUTH) {
    headers["x-dev-user-id"] = getStoredDevUserId();
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || "Something went wrong");
  }
  return data;
}

export const discussionApi = {
  getMeta: () => request("/meta"),
  resetDemoData: () => request("/dev/reset", { method: "POST" }),

  listThreads: (params = {}) => {
    const query = new URLSearchParams();
    if (params.category && params.category !== "all") {
      query.set("category", params.category);
    }
    if (params.courseId) query.set("courseId", params.courseId);
    if (params.skillId) query.set("skillId", params.skillId);
    if (params.tag) query.set("tag", params.tag);
    if (params.sort) query.set("sort", params.sort);
    if (params.search) query.set("search", params.search);

    const qs = query.toString();
    return request(`/threads${qs ? `?${qs}` : ""}`);
  },

  createThread: (payload) =>
    request("/threads", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getThreadDetail: (threadId) => request(`/threads/${threadId}`),

  updateThread: (threadId, payload) =>
    request(`/threads/${threadId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteThread: (threadId) =>
    request(`/threads/${threadId}`, {
      method: "DELETE",
    }),

  toggleAcceptedAnswer: (threadId, replyId) =>
    request(`/threads/${threadId}/accept`, {
      method: "PATCH",
      body: JSON.stringify({ replyId }),
    }),

  createReply: (threadId, body) =>
    request(`/threads/${threadId}/replies`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),

  updateReply: (replyId, body) =>
    request(`/replies/${replyId}`, {
      method: "PATCH",
      body: JSON.stringify({ body }),
    }),

  deleteReply: (replyId) =>
    request(`/replies/${replyId}`, {
      method: "DELETE",
    }),

  toggleVote: (targetType, targetId) =>
    request("/votes/toggle", {
      method: "POST",
      body: JSON.stringify({ targetType, targetId }),
    }),
};