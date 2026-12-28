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

app.use('/api', ensureDbConnection);

app.use('/api/auth', authRoutes);
app.use('/api/skills', skillRoutes);
app.use('/api/jobs', jobPostRoutes);
app.use('/api/cv', cvRoutes);
app.use('/api/cv-analysis', cvAnalysisRoutes);
app.use('/api/tailor', tailorRoutes);
app.use('/api/hiring', hiringRoutes);
app.use('/api/discussions', discussionRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/tracks', trackRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin/courses', adminRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/learning', learningRoutes);
app.use('/api/assessments', assessmentRoutes);
app.use('/api/certificates', certificateRoutes);
app.use('/api/profiles', profileRoutes);
app.use('/api/mentorship', mentorshipRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api', outcomesRoutes);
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
    return res.status(400).json({
      success: false,
      message: 'File is too large. Maximum size is 5MB.',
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
