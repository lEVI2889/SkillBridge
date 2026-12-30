import { buildJobSearchQuery } from '../utils/jobDisplayHelpers.js';

const API_BASE = import.meta.env?.VITE_API_BASE_URL || '';

const TOKEN_KEY = 'skillbridge_dev_token';
const USER_KEY = 'skillbridge_dev_user';

export function getStoredAuth() {
  const token = localStorage.getItem(TOKEN_KEY) || '';
  const rawUser = localStorage.getItem(USER_KEY);
  let user = null;
  try {
    user = rawUser ? JSON.parse(rawUser) : null;
  } catch {
    user = null;
  }
  return { token, user };
}

export function setStoredAuth(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStoredAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

async function request(path, { method = 'GET', body, token, signal } = {}) {
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = isFormData ? {} : { 'Content-Type': 'application/json' };
  const activeToken = token !== undefined ? token : getStoredAuth().token;
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    signal,
    body: body !== undefined ? (isFormData ? body : JSON.stringify(body)) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.errors = data.errors || {};
    throw err;
  }
  return data;
}

async function fetchBlob(path, { token, signal } = {}) {
  const headers = {};
  const activeToken = token !== undefined ? token : getStoredAuth().token;
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { headers, signal });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return res.blob();
}

function uploadWithProgress(path, formData, { token, signal, onProgress } = {}) {
  if (typeof XMLHttpRequest === 'undefined') {
    return request(path, { method: 'POST', body: formData, token, signal });
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}${path}`);

    const activeToken = token !== undefined ? token : getStoredAuth().token;
    if (activeToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${activeToken}`);
    }

    const abortHandler = () => {
      xhr.abort();
    };

    if (signal) {
      if (signal.aborted) {
        reject(new DOMException('Upload aborted', 'AbortError'));
        return;
      }
      signal.addEventListener('abort', abortHandler, { once: true });
    }

    xhr.upload.onprogress = (event) => {
      if (onProgress && event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (signal) signal.removeEventListener('abort', abortHandler);
      let data = {};
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
        return;
      }
      const err = new Error(data.message || `Upload failed (${xhr.status})`);
      err.status = xhr.status;
      err.errors = data.errors || {};
      reject(err);
    };

    xhr.onerror = () => {
      if (signal) signal.removeEventListener('abort', abortHandler);
      const err = new Error('Network error while uploading thumbnail.');
      err.status = 0;
      reject(err);
    };

    xhr.onabort = () => {
      if (signal) signal.removeEventListener('abort', abortHandler);
      reject(new DOMException('Upload aborted', 'AbortError'));
    };

    xhr.send(formData);
  });
}

export const api = {
  getDevPersonas: () => request('/api/auth/dev-personas'),
  devLogin: (personaId) => request('/api/auth/dev-login', { method: 'POST', body: { personaId } }),
  getSkills: (q = '') => request(`/api/skills${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  getSkillBySlug: (slug, opts = {}) =>
    request(`/api/skills/${encodeURIComponent(slug)}`, opts),
  getSkillGap: (opts = {}) => request('/api/skills/gap', opts),
  getLearningGoals: (opts = {}) => request('/api/skills/goals', opts),
  addLearningGoal: (payload, opts = {}) =>
    request('/api/skills/goals', { ...opts, method: 'POST', body: payload }),
  updateLearningGoal: (skillId, payload, opts = {}) =>
    request(`/api/skills/goals/${encodeURIComponent(skillId)}`, {
      ...opts,
      method: 'PATCH',
      body: payload,
    }),
  removeLearningGoal: (skillId, opts = {}) =>
    request(`/api/skills/goals/${encodeURIComponent(skillId)}`, {
      ...opts,
      method: 'DELETE',
    }),
  getPublicJobs: (status = 'open') =>
    request(`/api/jobs${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  searchJobs: (params = {}, opts = {}) => {
    const qs = buildJobSearchQuery(params);
    return request(`/api/jobs${qs ? `?${qs}` : ''}`, opts);
  },
  getSavedJobs: (opts = {}) => request('/api/jobs/saved', opts),
  saveJob: (id, opts = {}) =>
    request(`/api/jobs/${encodeURIComponent(id)}/save`, { ...opts, method: 'POST' }),
  unsaveJob: (id, opts = {}) =>
    request(`/api/jobs/${encodeURIComponent(id)}/save`, { ...opts, method: 'DELETE' }),
  getMyJobs: () => request('/api/jobs/mine'),
  createJob: (payload) => request('/api/jobs', { method: 'POST', body: payload }),
  updateJob: (id, payload) => request(`/api/jobs/${id}`, { method: 'PATCH', body: payload }),
  closeJob: (id) => request(`/api/jobs/${id}/close`, { method: 'PATCH' }),
  reopenJob: (id, payload) => request(`/api/jobs/${id}/reopen`, { method: 'PATCH', body: payload }),
  deleteJob: (id) => request(`/api/jobs/${id}`, { method: 'DELETE' }),

  // CV Upload & Management (/api/cv)
  listCVs: (opts = {}) => request('/api/cv', opts),
  getCV: (id, opts = {}) => request(`/api/cv/${id}`, opts),
  uploadCV: (formData, opts = {}) =>
    request('/api/cv/upload', { ...opts, method: 'POST', body: formData }),
  renameCV: (id, fileName, opts = {}) =>
    request(`/api/cv/${id}/rename`, { ...opts, method: 'PUT', body: { fileName } }),
  replaceCV: (id, formData, opts = {}) =>
    request(`/api/cv/${id}/replace`, { ...opts, method: 'PUT', body: formData }),
  deleteCV: (id, opts = {}) => request(`/api/cv/${id}`, { ...opts, method: 'DELETE' }),
  setActiveCV: (id, opts = {}) =>
    request(`/api/cv/${id}/set-active`, { ...opts, method: 'PUT' }),
  setTargetRole: (id, targetRole, opts = {}) =>
    request(`/api/cv/${id}/target-role`, { ...opts, method: 'PUT', body: { targetRole } }),
  addCVSkill: (id, payload, opts = {}) =>
    request(`/api/cv/${id}/skills`, { ...opts, method: 'POST', body: payload }),
  editCVSkill: (id, skillId, payload, opts = {}) =>
    request(`/api/cv/${id}/skills/${skillId}`, { ...opts, method: 'PUT', body: payload }),
  deleteCVSkill: (id, skillId, opts = {}) =>
    request(`/api/cv/${id}/skills/${skillId}`, { ...opts, method: 'DELETE' }),
  getCVFileBlob: (id, download = false, opts = {}) =>
    fetchBlob(`/api/cv/${id}/file${download ? '?download=1' : ''}`, opts),

  // AI CV Analysis — Module 2 (/api/cv-analysis)
  getCVAnalysisQuota: (opts = {}) => request('/api/cv-analysis/quota', opts),
  analyzeCV: (payload, opts = {}) =>
    request('/api/cv-analysis/analyze', { ...opts, method: 'POST', body: payload }),
  getCVAnalysisHistory: (opts = {}) => request('/api/cv-analysis/history', opts),
  getCVAnalysisById: (analysisId, opts = {}) =>
    request(`/api/cv-analysis/${analysisId}`, opts),

  // Tailored CV Summary & Cover Letter Studio — Module 3 Tier A (/api/tailor)
  generateTailoredDoc: (payload, opts = {}) =>
    request('/api/tailor/generate', { ...opts, method: 'POST', body: payload }),
  listTailoredDocs: (opts = {}) => request('/api/tailor', opts),
  getTailoredDoc: (id, opts = {}) => request(`/api/tailor/${encodeURIComponent(id)}`, opts),
  updateTailoredDoc: (id, payload, opts = {}) =>
    request(`/api/tailor/${encodeURIComponent(id)}`, { ...opts, method: 'PUT', body: payload }),
  deleteTailoredDoc: (id, opts = {}) =>
    request(`/api/tailor/${encodeURIComponent(id)}`, { ...opts, method: 'DELETE' }),
  downloadTailoredDocPdfBlob: (id, opts = {}) =>
    fetchBlob(`/api/tailor/${encodeURIComponent(id)}/pdf`, opts),

  // Anonymized Candidate Search & Hiring Pipeline — Module 3 Tier B (/api/hiring)
  searchAnonymizedCandidates: (params = {}, opts = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        query.set(key, String(value).trim());
      }
    });
    const qs = query.toString();
    return request(`/api/hiring/candidates${qs ? `?${qs}` : ''}`, opts);
  },
  getHiringPipeline: (stage = '', opts = {}) =>
    request(`/api/hiring/pipeline${stage ? `?stage=${encodeURIComponent(stage)}` : ''}`, opts),
  shortlistCandidate: (payload, opts = {}) =>
    request('/api/hiring/shortlist', { ...opts, method: 'POST', body: payload }),
  sendInterviewInvite: (pipelineId, payload, opts = {}) =>
    request(`/api/hiring/pipeline/${encodeURIComponent(pipelineId)}/invite`, {
      ...opts,
      method: 'POST',
      body: payload,
    }),
  recordHiringOutcome: (pipelineId, payload, opts = {}) =>
    request(`/api/hiring/pipeline/${encodeURIComponent(pipelineId)}/outcome`, {
      ...opts,
      method: 'PATCH',
      body: payload,
    }),
  removeFromPipeline: (pipelineId, opts = {}) =>
    request(`/api/hiring/pipeline/${encodeURIComponent(pipelineId)}`, {
      ...opts,
      method: 'DELETE',
    }),
  getMyInterviewInvites: (opts = {}) => request('/api/hiring/my-invites', opts),
  respondToInterviewInvite: (inviteId, decision, opts = {}) =>
    request(`/api/hiring/my-invites/${encodeURIComponent(inviteId)}/respond`, {
      ...opts,
      method: 'PATCH',
      body: { decision },
    }),

  // AI Mock Interview Coach — Module 3 (/api/mock-interviews)
  startMockInterview: (payload, opts = {}) =>
    request('/api/mock-interviews/start', { ...opts, method: 'POST', body: payload }),
  listMockInterviews: (opts = {}) => request('/api/mock-interviews', opts),
  getMockInterview: (id, opts = {}) =>
    request(`/api/mock-interviews/${encodeURIComponent(id)}`, opts),
  saveMockInterviewDraft: (id, answers, opts = {}) =>
    request(`/api/mock-interviews/${encodeURIComponent(id)}/draft`, {
      ...opts,
      method: 'PATCH',
      body: { answers },
    }),
  submitMockInterview: (id, answers, opts = {}) =>
    request(`/api/mock-interviews/${encodeURIComponent(id)}/submit`, {
      ...opts,
      method: 'POST',
      body: { answers },
    }),
  deleteMockInterview: (id, opts = {}) =>
    request(`/api/mock-interviews/${encodeURIComponent(id)}`, {
      ...opts,
      method: 'DELETE',
    }),

  // Discussions / Community Forum
  getDiscussionMeta: (opts = {}) => request('/api/discussions/meta', opts),
  resetDiscussionDemo: (opts = {}) =>
    request('/api/discussions/dev/reset', { ...opts, method: 'POST' }),
  listThreads: (params = {}, opts = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        query.set(key, String(value));
      }
    });
    const qs = query.toString();
    return request(`/api/discussions/threads${qs ? `?${qs}` : ''}`, opts);
  },
  createThread: (payload, opts = {}) =>
    request('/api/discussions/threads', { ...opts, method: 'POST', body: payload }),
  getThreadDetail: (id, opts = {}) => request(`/api/discussions/threads/${id}`, opts),
  updateThread: (id, payload, opts = {}) =>
    request(`/api/discussions/threads/${id}`, { ...opts, method: 'PATCH', body: payload }),
  deleteThread: (id, opts = {}) =>
    request(`/api/discussions/threads/${id}`, { ...opts, method: 'DELETE' }),
  toggleAcceptedAnswer: (threadId, replyId, opts = {}) =>
    request(`/api/discussions/threads/${threadId}/accept`, {
      ...opts,
      method: 'PATCH',
      body: { replyId },
    }),
  createReply: (threadId, body, opts = {}) =>
    request(`/api/discussions/threads/${threadId}/replies`, {
      ...opts,
      method: 'POST',
      body: { body },
    }),
  updateReply: (replyId, body, opts = {}) =>
    request(`/api/discussions/replies/${replyId}`, {
      ...opts,
      method: 'PATCH',
      body: { body },
    }),
  deleteReply: (replyId, opts = {}) =>
    request(`/api/discussions/replies/${replyId}`, { ...opts, method: 'DELETE' }),
  toggleDiscussionVote: (targetType, targetId, opts = {}) =>
    request('/api/discussions/votes/toggle', {
      ...opts,
      method: 'POST',
      body: { targetType, targetId },
    }),

  // Courses, Approvals & Thumbnails (/api/courses, /api/admin/courses, /api/uploads)
  listPublishedCourses: (opts = {}) => request('/api/courses', opts),
  getPublishedCourse: (id, opts = {}) => request(`/api/courses/${id}`, opts),
  getMyCourses: (opts = {}) => request('/api/courses/mine', opts),
  createCourse: (payload, opts = {}) =>
    request('/api/courses', { ...opts, method: 'POST', body: payload }),
  updateCourse: (id, payload, opts = {}) =>
    request(`/api/courses/${id}`, { ...opts, method: 'PUT', body: payload }),
  deleteCourse: (id, opts = {}) =>
    request(`/api/courses/${id}`, { ...opts, method: 'DELETE' }),
  submitCourse: (id, opts = {}) =>
    request(`/api/courses/${id}/submit`, { ...opts, method: 'POST' }),
  getCourseContent: (id, opts = {}) => request(`/api/courses/${id}/content`, opts),
  listPendingCourses: (opts = {}) => request('/api/admin/courses/pending', opts),
  reviewCourse: (id, payload, opts = {}) =>
    request(`/api/admin/courses/${id}/review`, { ...opts, method: 'POST', body: payload }),
  uploadCourseThumbnail: (formData, opts = {}) =>
    uploadWithProgress('/api/uploads/thumbnail', formData, opts),
  uploadLessonAttachment: (formData, opts = {}) =>
    uploadWithProgress('/api/uploads/lesson-attachment', formData, opts),

  // Career Tracks (/api/tracks)
  listPublishedTracks: (opts = {}) => request('/api/tracks', opts),
  listCatalogCourses: (params = {}, opts = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '' && value !== null) qs.set(key, Array.isArray(value) ? value.join(',') : String(value));
    });
    return request(`/api/catalog/courses${qs.size ? `?${qs}` : ''}`, opts);
  },
  listCatalogTracks: (params = {}, opts = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '' && value !== null) qs.set(key, String(value));
    });
    return request(`/api/catalog/tracks${qs.size ? `?${qs}` : ''}`, opts);
  },
  getCatalogRecommendations: (opts = {}) => request('/api/catalog/recommendations', opts),
  getCatalogCourse: (id, opts = {}) =>
    request(`/api/catalog/courses/${encodeURIComponent(id)}`, opts),
  getCatalogTrack: (id, opts = {}) =>
    request(`/api/catalog/tracks/${encodeURIComponent(id)}`, opts),
  getTrackReadiness: (id, opts = {}) =>
    request(`/api/tracks/${encodeURIComponent(id)}/readiness`, opts),
  getMyTracks: (opts = {}) => request('/api/tracks/mine', opts),
  createTrack: (payload, opts = {}) =>
    request('/api/tracks', { ...opts, method: 'POST', body: payload }),
  updateTrack: (id, payload, opts = {}) =>
    request(`/api/tracks/${id}`, { ...opts, method: 'PUT', body: payload }),
  deleteTrack: (id, opts = {}) =>
    request(`/api/tracks/${id}`, { ...opts, method: 'DELETE' }),
  publishTrack: (id, opts = {}) =>
    request(`/api/tracks/${id}/publish`, { ...opts, method: 'POST' }),

  // Coupons, Checkout, Enrollments & Receipts (/api/coupons, /api/payments)
  getPaymentPricing: (opts = {}) => request('/api/payments/pricing', opts),
  validateCoupon: (payload, opts = {}) =>
    request('/api/payments/coupon/validate', { ...opts, method: 'POST', body: payload }),
  checkout: (payload, opts = {}) =>
    request('/api/payments/checkout', { ...opts, method: 'POST', body: payload }),
  getMyEnrollments: (opts = {}) => request('/api/payments/enrollments', opts),
  completeMyCourse: (courseId, opts = {}) =>
    request(`/api/payments/enrollments/${encodeURIComponent(courseId)}/complete`, {
      ...opts,
      method: 'POST',
    }),
  getMyPayments: (opts = {}) => request('/api/payments/mine', opts),
  getMySubscription: (opts = {}) => request('/api/payments/subscription/me', opts),
  getPaymentStatus: (transactionId, opts = {}) =>
    request(`/api/payments/status/${encodeURIComponent(transactionId)}`, opts),
  cancelStripeCheckout: (transactionId, opts = {}) =>
    request(`/api/payments/stripe/cancel/${encodeURIComponent(transactionId)}`, {
      ...opts,
      method: 'POST',
    }),
  getInstructorSales: (params = {}, opts = {}) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.status) qs.set('status', String(params.status));
    const query = qs.toString();
    return request(`/api/payments/sales/mine${query ? `?${query}` : ''}`, opts);
  },
  getOutcomes: (params = {}, opts = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });
    return request(`/api/dashboard/outcomes${query.size ? `?${query}` : ''}`, opts);
  },
  recordEmploymentOutcome: (payload, opts = {}) =>
    request('/api/dashboard/outcomes/employment', { ...opts, method: 'POST', body: payload }),
  getMyEarnings: (params = {}, opts = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });
    return request(`/api/earnings/mine${query.size ? `?${query}` : ''}`, opts);
  },
  getEarningsSummary: (scope = 'real', opts = {}) =>
    request(`/api/earnings/summary?scope=${encodeURIComponent(scope)}`, opts),
  getMyPayouts: (scope = 'real', opts = {}) =>
    request(`/api/payouts/mine?scope=${encodeURIComponent(scope)}`, opts),
  createPayout: (payload, opts = {}) =>
    request('/api/payouts', { ...opts, method: 'POST', body: payload }),
  cancelPayout: (id, opts = {}) =>
    request(`/api/payouts/${encodeURIComponent(id)}/cancel`, { ...opts, method: 'POST' }),
  getAdminPayouts: (params = {}, opts = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });
    return request(`/api/admin/payouts${query.size ? `?${query}` : ''}`, opts);
  },
  approvePayout: (id, opts = {}) =>
    request(`/api/admin/payouts/${encodeURIComponent(id)}/approve`, { ...opts, method: 'POST' }),
  rejectPayout: (id, reason, opts = {}) =>
    request(`/api/admin/payouts/${encodeURIComponent(id)}/reject`, {
      ...opts,
      method: 'POST',
      body: { reason },
    }),
  markPayoutPaid: (id, payoutReference, opts = {}) =>
    request(`/api/admin/payouts/${encodeURIComponent(id)}/mark-paid`, {
      ...opts,
      method: 'POST',
      body: { payoutReference },
    }),
  getAdminPayments: (params = {}, opts = {}) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.status) qs.set('status', String(params.status));
    if (params.provider) qs.set('provider', String(params.provider));
    if (params.search) qs.set('search', String(params.search));
    const query = qs.toString();
    return request(`/api/payments/admin${query ? `?${query}` : ''}`, opts);
  },
  refundAdminPayment: (id, reason, opts = {}) =>
    request(`/api/payments/admin/${encodeURIComponent(id)}/refund`, {
      ...opts,
      method: 'POST',
      body: { reason },
    }),
  downloadReceiptBlob: (id, opts = {}) => fetchBlob(`/api/payments/${id}/receipt`, opts),
  getMyCoupons: (opts = {}) => request('/api/coupons/mine', opts),
  createCoupon: (payload, opts = {}) =>
    request('/api/coupons', { ...opts, method: 'POST', body: payload }),
  updateCoupon: (id, payload, opts = {}) =>
    request(`/api/coupons/${id}`, { ...opts, method: 'PUT', body: payload }),
  deleteCoupon: (id, opts = {}) =>
    request(`/api/coupons/${id}`, { ...opts, method: 'DELETE' }),
  getAdminCoupons: (params = {}, opts = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });
    return request(`/api/coupons/admin${query.size ? `?${query}` : ''}`, opts);
  },
  createPlatformCoupon: (payload, opts = {}) =>
    request('/api/coupons/admin', { ...opts, method: 'POST', body: payload }),
  updatePlatformCoupon: (id, payload, opts = {}) =>
    request(`/api/coupons/admin/${encodeURIComponent(id)}`, { ...opts, method: 'PUT', body: payload }),
  deletePlatformCoupon: (id, opts = {}) =>
    request(`/api/coupons/admin/${encodeURIComponent(id)}`, { ...opts, method: 'DELETE' }),




// Reviews & Owner Single-Reply (/api/reviews)
  listReviews: (targetType, targetId, opts = {}) =>
    request(`/api/reviews/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`, opts),
  createReview: (targetType, targetId, payload, opts = {}) =>
    request(`/api/reviews/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`, {
      ...opts,
      method: 'POST',
      body: payload,
    }),
  updateReview: (reviewId, payload, opts = {}) =>
    request(`/api/reviews/${encodeURIComponent(reviewId)}`, {
      ...opts,
      method: 'PATCH',
      body: payload,
    }),
  deleteReview: (reviewId, opts = {}) =>
    request(`/api/reviews/${encodeURIComponent(reviewId)}`, {
      ...opts,
      method: 'DELETE',
    }),
  replyToReview: (reviewId, body, opts = {}) =>
    request(`/api/reviews/${encodeURIComponent(reviewId)}/reply`, {
      ...opts,
      method: 'POST',
      body: { body },
    }),

  // Moderation Reports & Cloudinary Screenshot Evidence (/api/reports, /api/uploads/report-evidence)
  uploadReportEvidence: (formData, opts = {}) =>
    uploadWithProgress('/api/uploads/report-evidence', formData, opts),
  createReport: (payload, opts = {}) =>
    request('/api/reports', { ...opts, method: 'POST', body: payload }),
  getMyReports: (opts = {}) => request('/api/reports/mine', opts),
  getGroupedAdminReports: ({ status = 'active', targetType = '' } = {}, opts = {}) => {
    const qs = new URLSearchParams();
    if (status) qs.set('status', status);
    if (targetType) qs.set('targetType', targetType);
    const query = qs.toString();
    return request(`/api/reports/admin/grouped${query ? `?${query}` : ''}`, opts);
  },
  resolveGroupedReports: (targetType, targetId, payload, opts = {}) =>
    request(
      `/api/reports/admin/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`,
      { ...opts, method: 'PATCH', body: payload }
    ),
// Tier A (Member 4): Learning Progress & Notes (/api/learning)
  getMyLearning: (opts = {}) => request('/api/learning/my-courses', opts),
  getCourseLearningState: (courseId, opts = {}) =>
    request(`/api/learning/courses/${encodeURIComponent(courseId)}`, opts),
  updateLessonProgress: (courseId, lessonId, payload, opts = {}) =>
    request(
      `/api/learning/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}`,
      { ...opts, method: 'PUT', body: payload }
    ),
  addLessonNote: (courseId, lessonId, payload, opts = {}) =>
    request(
      `/api/learning/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/notes`,
      { ...opts, method: 'POST', body: payload }
    ),
  updateLessonNote: (courseId, lessonId, noteId, payload, opts = {}) =>
    request(
      `/api/learning/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/notes/${encodeURIComponent(noteId)}`,
      { ...opts, method: 'PUT', body: payload }
    ),
  deleteLessonNote: (courseId, lessonId, noteId, opts = {}) =>
    request(
      `/api/learning/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/notes/${encodeURIComponent(noteId)}`,
      { ...opts, method: 'DELETE' }
    ),

  // Tier A (Member 4): Timed Skill Assessments (/api/assessments)
  getManagedAssessment: (courseId, opts = {}) =>
    request(`/api/assessments/course/${encodeURIComponent(courseId)}/manage`, opts),
  upsertManagedAssessment: (courseId, payload, opts = {}) =>
    request(`/api/assessments/course/${encodeURIComponent(courseId)}/manage`, {
      ...opts,
      method: 'PUT',
      body: payload,
    }),
  getAssessmentSummary: (courseId, opts = {}) =>
    request(`/api/assessments/course/${encodeURIComponent(courseId)}`, opts),
  startAssessmentAttempt: (courseId, opts = {}) =>
    request(`/api/assessments/course/${encodeURIComponent(courseId)}/start`, {
      ...opts,
      method: 'POST',
    }),
  submitAssessmentAttempt: (attemptId, answers, opts = {}) =>
    request(`/api/assessments/attempts/${encodeURIComponent(attemptId)}/submit`, {
      ...opts,
      method: 'POST',
      body: { answers },
    }),

  // Tier A (Member 4): Certificates & Public Verification (/api/certificates)
  getMyCertificates: (opts = {}) => request('/api/certificates/mine', opts),
  verifyCertificate: (code, opts = {}) =>
    request(`/api/certificates/${encodeURIComponent(code)}/verify`, opts),
  getCertificatePdfBlob: (code, inline = false, opts = {}) =>
    fetchBlob(
      `/api/certificates/${encodeURIComponent(code)}/pdf${inline ? '?inline=1' : ''}`,
      opts
    ),

  // Tier A (Member 4): Public Profiles & Verified Skills (/api/profiles)
  getMyProfile: (opts = {}) => request('/api/profiles/me', opts),
  updateMyProfile: (payload, opts = {}) =>
    request('/api/profiles/me', { ...opts, method: 'PUT', body: payload }),
  getPublicProfile: (slug, opts = {}) =>
    request(`/api/profiles/${encodeURIComponent(slug)}`, opts),
  // Tier B (Member 4): Mentorship & Google Calendar (/api/mentorship)
  listMentors: (params = {}, opts = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        qs.set(key, String(value));
      }
    });
    const query = qs.toString();
    return request(`/api/mentorship/mentors${query ? `?${query}` : ''}`, opts);
  },
  getMentorBySlug: (slug, opts = {}) =>
    request(`/api/mentorship/mentors/${encodeURIComponent(slug)}`, opts),
  getMentorSlots: (slug, params = {}, opts = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        qs.set(key, String(value));
      }
    });
    const query = qs.toString();
    return request(`/api/mentorship/mentors/${encodeURIComponent(slug)}/slots${query ? `?${query}` : ''}`, opts);
  },
  getMyMentorProfile: (opts = {}) => request('/api/mentorship/mentor/profile', opts),
  saveMyMentorProfile: (payload, opts = {}) =>
    request('/api/mentorship/mentor/profile', { ...opts, method: 'PUT', body: payload }),
  createMentorshipSession: (payload, opts = {}) =>
    request('/api/mentorship/sessions', { ...opts, method: 'POST', body: payload }),
  listMentorshipSessions: (params = {}, opts = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        qs.set(key, String(value));
      }
    });
    const query = qs.toString();
    return request(`/api/mentorship/sessions${query ? `?${query}` : ''}`, opts);
  },
  updateMentorshipSessionStatus: (id, payload, opts = {}) =>
    request(`/api/mentorship/sessions/${encodeURIComponent(id)}/status`, {
      ...opts,
      method: 'PATCH',
      body: payload,
    }),
  rescheduleMentorshipSession: (id, payload, opts = {}) =>
    request(`/api/mentorship/sessions/${encodeURIComponent(id)}/reschedule`, {
      ...opts,
      method: 'PATCH',
      body: payload,
    }),
  syncMentorshipSessionCalendar: (id, opts = {}) =>
    request(`/api/mentorship/sessions/${encodeURIComponent(id)}/sync-calendar`, {
      ...opts,
      method: 'POST',
    }),
  getMentorshipSessionIcsBlob: (id, opts = {}) =>
    fetchBlob(`/api/mentorship/sessions/${encodeURIComponent(id)}/ics`, opts),
  getGoogleCalendarStatus: (opts = {}) => request('/api/mentorship/google/status', opts),
  startGoogleCalendarConnect: (returnTo = '/mentorship', opts = {}) =>
    request('/api/mentorship/google/connect', { ...opts, method: 'POST', body: { returnTo } }),
  updateGoogleCalendarSettings: (payload, opts = {}) =>
    request('/api/mentorship/google/settings', { ...opts, method: 'PATCH', body: payload }),
  disconnectGoogleCalendar: (opts = {}) =>
    request('/api/mentorship/google/disconnect', { ...opts, method: 'DELETE' }),
};