const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');
const { connectDB } = require('./config/db');

const authRoutes = require('./routes/authRoutes');
const skillRoutes = require('./routes/skillRoutes');
const jobPostRoutes = require('./routes/jobPostRoutes');
const cvRoutes = require('./routes/cvRoutes');
const cvAnalysisRoutes = require('./routes/cvAnalysisRoutes');
const tailorRoutes = require('./routes/tailorRoutes');
const hiringRoutes = require('./routes/hiringRoutes');
const mockInterviewRoutes = require('./routes/mockInterviewRoutes');
const discussionRoutes = require('./modules/discussions/routes/discussion.routes');
const courseRoutes = require('./routes/courseRoutes');
const trackRoutes = require('./routes/trackRoutes');
const couponRoutes = require('./routes/couponRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const reviewRoutes = require('./routes/reviewRoutes');   
const reportRoutes = require('./routes/reportRoutes');
const learningRoutes = require('./routes/learningRoutes');
const assessmentRoutes = require('./routes/assessmentRoutes');
const certificateRoutes = require('./routes/certificateRoutes');
const profileRoutes = require('./routes/profileRoutes');
const mentorshipRoutes = require('./routes/mentorshipRoutes');
const { isDevAuthEnabled, requireAuth, requireRole } = require('./middleware/auth');
const catalogRoutes = require('./course-api/src/routes/catalogRoutes');
const paymentController = require('./controllers/paymentController');
const catalogController = require('./course-api/src/controllers/catalogController');
const asyncHandler = require('./utils/asyncHandler');
const outcomesRoutes = require('./course-api/src/routes/outcomesRoutes');

const app = express();
app.set('trust proxy', 1);

function getAllowedOrigins() {
  const raw = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  const origins = raw
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (process.env.VERCEL_URL) {
    const normalizedVercelHost = process.env.VERCEL_URL.trim()
      .replace(/^https?:\/\//, '')
      .replace(/\/+$/, '');
    if (normalizedVercelHost) {
      const vercelOrigin = `https://${normalizedVercelHost}`;
      if (!origins.includes(vercelOrigin)) {
        origins.push(vercelOrigin);
      }
    }
  }
  return origins;
}

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const allowedOrigins = getAllowedOrigins();
      const normalized = origin.trim().replace(/\/+$/, '');
      if (allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);

// Stripe requires the exact unparsed JSON body for signature verification.
// This route intentionally precedes express.json() and is the only raw-body route.
app.post(
  '/api/payments/stripe/webhook',
  express.raw({ type: 'application/json' }),
  ensureDbConnection,
  (req, res, next) => paymentController.stripeWebhook(req, res, next)
);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '256kb' }));

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'skillbridge-backend',
    devAuthEnabled: isDevAuthEnabled(),
  });
});

async function ensureDbConnection(req, res, next) {
  if (
    mongoose.connection.readyState !== 1 &&
    (Boolean(process.env.VERCEL) || Boolean(process.env.MONGODB_URI))
  ) {
    try {
      await connectDB();
    } catch (err) {
      return next(err);
    }
  }
  return next();
}

function unwrapRouter(mod, name) {
  let candidate = mod;
  if (candidate && typeof candidate !== 'function' && typeof candidate.default === 'function') {
    candidate = candidate.default;
  }
  if (typeof candidate !== 'function') {
    const keys = candidate && typeof candidate === 'object' ? Object.keys(candidate) : [];
    throw new TypeError(
      `Invalid Express router export for ${name}: expected function, got ${typeof candidate}` +
        (keys.length ? ` (keys: ${keys.join(', ')})` : '')
    );
  }
  return candidate;
}

app.use('/api', ensureDbConnection);

app.use('/api/auth', unwrapRouter(authRoutes, 'authRoutes'));
app.use('/api/skills', unwrapRouter(skillRoutes, 'skillRoutes'));
app.use('/api/jobs', unwrapRouter(jobPostRoutes, 'jobPostRoutes'));
app.use('/api/cv', unwrapRouter(cvRoutes, 'cvRoutes'));
app.use('/api/cv-analysis', unwrapRouter(cvAnalysisRoutes, 'cvAnalysisRoutes'));
app.use('/api/tailor', unwrapRouter(tailorRoutes, 'tailorRoutes'));
app.use('/api/hiring', unwrapRouter(hiringRoutes, 'hiringRoutes'));
app.use('/api/mock-interviews', unwrapRouter(mockInterviewRoutes, 'mockInterviewRoutes'));
app.use('/api/discussions', unwrapRouter(discussionRoutes, 'discussionRoutes'));
app.use('/api/courses', unwrapRouter(courseRoutes, 'courseRoutes'));
app.use('/api/tracks', unwrapRouter(trackRoutes, 'trackRoutes'));
app.use('/api/coupons', unwrapRouter(couponRoutes, 'couponRoutes'));
app.use('/api/payments', unwrapRouter(paymentRoutes, 'paymentRoutes'));
app.use('/api/admin/courses', unwrapRouter(adminRoutes, 'adminRoutes'));
app.use('/api/uploads', unwrapRouter(uploadRoutes, 'uploadRoutes'));
app.use('/api/reviews', unwrapRouter(reviewRoutes, 'reviewRoutes'));
app.use('/api/reports', unwrapRouter(reportRoutes, 'reportRoutes'));
app.use('/api/learning', unwrapRouter(learningRoutes, 'learningRoutes'));
app.use('/api/assessments', unwrapRouter(assessmentRoutes, 'assessmentRoutes'));
app.use('/api/certificates', unwrapRouter(certificateRoutes, 'certificateRoutes'));
app.use('/api/profiles', unwrapRouter(profileRoutes, 'profileRoutes'));
app.use('/api/mentorship', unwrapRouter(mentorshipRoutes, 'mentorshipRoutes'));
app.use('/api/catalog', unwrapRouter(catalogRoutes, 'catalogRoutes'));
app.use('/api', unwrapRouter(outcomesRoutes, 'outcomesRoutes'));
app.get(
  '/api/recommendations',
  requireAuth,
  requireRole('learner'),
  asyncHandler(catalogController.getRecommendations)
);

app.use((req, res) => {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    const maxSizeMb = Number(
      ((Number(process.env.MAX_FILE_SIZE) || 5 * 1024 * 1024) / (1024 * 1024)).toFixed(2)
    );
    return res.status(400).json({
      success: false,
      message: `File is too large. Maximum size is ${maxSizeMb} MB.`,
    });
  }
  if (err && err.message === 'Only PDF and DOCX files are allowed!') {
    return res.status(400).json({
      success: false,
      message: err.message,
    });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Request payload exceeds the maximum allowed size.' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Malformed JSON request body.' });
  }
  if (err && err.name === 'ValidationError') {
    return res.status(400).json({
      message: err.message || 'Validation failed.',
      errors: Object.values(err.errors || {}).map((item) => item.message),
    });
  }
  if (err && err.name === 'CastError') {
    return res.status(400).json({ message: 'Invalid resource identifier.' });
  }
  if (err && err.code === 11000) {
    return res.status(409).json({ message: 'A record with that value already exists.' });
  }
  if (err && Number.isInteger(err.status) && err.status >= 400 && err.status < 600) {
    if (err.status >= 500) {
      console.error(err);
      return res.status(err.status).json({
        message: err.expose ? err.message : 'Internal server error.',
      });
    }
    return res.status(err.status).json({
      message: err.message,
      ...(err.errors ? { errors: err.errors } : {}),
    });
  }
  console.error(err);
  return res.status(500).json({ message: 'Internal server error.' });
});

module.exports = app;
