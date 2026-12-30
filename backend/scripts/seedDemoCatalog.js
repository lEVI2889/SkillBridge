const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const crypto = require('crypto');
const fs = require('fs');
const mongoose = require('mongoose');
const PDFDocument = require('pdfkit');
const { connectDB, disconnectDB } = require('../config/db');
const { DEV_PERSONAS } = require('../routes/authRoutes');
const User = require('../models/User');
const Skill = require('../models/Skill');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const Coupon = require('../models/Coupon');
const CouponUsage = require('../models/CouponUsage');
const CouponUserLimit = require('../models/CouponUserLimit');
const JobPost = require('../models/JobPost');
const CV = require('../models/CV');
const CVAnalysis = require('../models/CVAnalysis');
const Review = require('../models/Review');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const Earning = require('../course-api/src/models/Earning');
const PayoutRequest = require('../course-api/src/models/PayoutRequest');
const DemoHiringOutcome = require('../course-api/src/models/DemoHiringOutcome');
const { fulfillPayment, reversePaymentEarnings } = require('../controllers/paymentController');
const { roundBdt } = require('../utils/money');
const { getUploadDir } = require('../middleware/upload');
const { seed: seedM3 } = require('../course-api/src/scripts/seedM3Demo');
const { clean: cleanM3 } = require('../course-api/src/scripts/cleanM3Demo');

const INSTRUCTOR_ONE = '640000000000000000000005';
const INSTRUCTOR_TWO = '640000000000000000000007';
const LEARNER_ONE = '640000000000000000000003';
const LEARNER_TWO = '640000000000000000000004';
const RECRUITER_ONE = '640000000000000000000001';
const RECRUITER_TWO = '640000000000000000000002';
const REVIEWERS = [
  { id: '650000000000000000000001', name: 'Maliha Sultana', email: 'maliha.sultana@skillbridge.local' },
  { id: '650000000000000000000002', name: 'Imran Hossain', email: 'imran.hossain@skillbridge.local' },
  { id: '650000000000000000000003', name: 'Sadia Akter', email: 'sadia.akter@skillbridge.local' },
  { id: '650000000000000000000004', name: 'Rafiul Islam', email: 'rafiul.islam@skillbridge.local' },
];

const REQUIRED_SKILLS = [
  'JavaScript', 'TypeScript', 'React', 'Tailwind CSS', 'HTML & CSS',
  'Node.js', 'Express.js', 'REST APIs', 'MongoDB', 'PostgreSQL', 'SQL',
  'Python', 'Machine Learning', 'Data Analysis', 'Git', 'Docker', 'AWS',
  'UI/UX Design', 'Communication',
];

const courseBlueprints = [
  {
    key: 'farhan-react-ui',
    instructor: INSTRUCTOR_ONE,
    title: 'Building Reliable React Interfaces',
    description: 'Design maintainable React interfaces with reusable components, clear state boundaries, and practical accessibility checks.',
    price: 1200,
    level: 'beginner',
    skills: ['React', 'JavaScript', 'HTML & CSS'],
    accent: '#dc7765',
  },
  {
    key: 'farhan-javascript-apps',
    instructor: INSTRUCTOR_ONE,
    title: 'Practical JavaScript for Web Applications',
    description: 'Work through browser events, asynchronous requests, modular code, and debugging techniques used in everyday product teams.',
    price: 850,
    level: 'beginner',
    skills: ['JavaScript', 'Git', 'Communication'],
    accent: '#c58b48',
  },
  {
    key: 'farhan-typescript',
    instructor: INSTRUCTOR_ONE,
    title: 'TypeScript for Product Interfaces',
    description: 'Add reliable types to React features, model API responses, and improve refactoring confidence in growing applications.',
    price: 1550,
    level: 'intermediate',
    skills: ['TypeScript', 'React', 'Git'],
    accent: '#5776a9',
  },
  {
    key: 'farhan-tailwind',
    instructor: INSTRUCTOR_ONE,
    title: 'Creating a Tailwind CSS Design System',
    description: 'Build consistent layouts, responsive patterns, and reusable design tokens for polished production interfaces.',
    price: 750,
    level: 'beginner',
    skills: ['Tailwind CSS', 'HTML & CSS', 'UI/UX Design'],
    accent: '#397e86',
  },
  {
    key: 'farhan-node-api',
    instructor: INSTRUCTOR_ONE,
    title: 'Node.js API Foundations',
    description: 'Build structured HTTP endpoints with validation, error handling, authentication boundaries, and documented request flows.',
    price: 1800,
    level: 'intermediate',
    skills: ['Node.js', 'Express.js', 'REST APIs'],
    accent: '#648253',
  },
  {
    key: 'farhan-react-performance',
    instructor: INSTRUCTOR_ONE,
    title: 'Advanced React Performance Workshop',
    description: 'Profile interface bottlenecks, reduce unnecessary rendering, and make evidence-based performance improvements.',
    price: 2600,
    level: 'advanced',
    skills: ['React', 'TypeScript', 'JavaScript'],
    accent: '#775d91',
  },
  {
    key: 'farhan-html-free',
    instructor: INSTRUCTOR_ONE,
    title: 'HTML and CSS Essentials',
    description: 'Learn semantic page structure, responsive styling, and the browser fundamentals behind accessible web pages.',
    price: 0,
    level: 'beginner',
    skills: ['HTML & CSS', 'JavaScript'],
    accent: '#478c9b',
  },
  {
    key: 'farhan-low-price',
    instructor: INSTRUCTOR_ONE,
    title: 'React Components: A Short Practice Course',
    description: 'Practice component composition, props, and concise UI state patterns in a focused set of lessons. Use coupon GET10 for 10% off.',
    price: 30,
    level: 'beginner',
    skills: ['React', 'JavaScript'],
    accent: '#b16e72',
  },
  {
    key: 'tanvir-python-analysis',
    instructor: INSTRUCTOR_TWO,
    title: 'Python for Business Data Analysis',
    description: 'Clean practical datasets, summarize trends, and communicate useful findings with a repeatable Python workflow.',
    price: 1400,
    level: 'beginner',
    skills: ['Python', 'Data Analysis', 'SQL'],
    accent: '#4c8295',
  },
  {
    key: 'tanvir-sql-reporting',
    instructor: INSTRUCTOR_TWO,
    title: 'SQL Reporting for Growing Teams',
    description: 'Write clear queries, combine related tables, and turn operational questions into dependable reports.',
    price: 450,
    level: 'beginner',
    skills: ['SQL', 'PostgreSQL', 'Communication'],
    accent: '#6f9367',
  },
  {
    key: 'tanvir-postgres',
    instructor: INSTRUCTOR_TWO,
    title: 'PostgreSQL Data Modeling and Queries',
    description: 'Model relational data, select useful indexes, and write queries that stay understandable as requirements grow.',
    price: 1900,
    level: 'intermediate',
    skills: ['PostgreSQL', 'SQL', 'Git'],
    accent: '#5673a1',
  },
  {
    key: 'tanvir-machine-learning',
    instructor: INSTRUCTOR_TWO,
    title: 'Machine Learning Project Foundations',
    description: 'Prepare training data, compare baseline models, and explain evaluation results for a small applied project.',
    price: 2400,
    level: 'advanced',
    skills: ['Machine Learning', 'Python', 'Data Analysis'],
    accent: '#8b7655',
  },
  {
    key: 'tanvir-cloud-deploy',
    instructor: INSTRUCTOR_TWO,
    title: 'Deploying Services with Docker and AWS',
    description: 'Package a small service, configure a deployment environment, and review practical cloud operations.',
    price: 2800,
    level: 'advanced',
    skills: ['Docker', 'AWS', 'Node.js'],
    accent: '#517c9a',
  },
  {
    key: 'tanvir-rest',
    instructor: INSTRUCTOR_TWO,
    title: 'REST API Design with Express',
    description: 'Plan resource-oriented endpoints and implement consistent validation, status codes, and error responses.',
    price: 1600,
    level: 'intermediate',
    skills: ['REST APIs', 'Express.js', 'JavaScript'],
    accent: '#64865c',
  },
  {
    key: 'tanvir-data-free',
    instructor: INSTRUCTOR_TWO,
    title: 'Making Clear Decisions with Data',
    description: 'Learn a practical approach to asking measurable questions, reading simple reports, and presenting findings.',
    price: 0,
    level: 'beginner',
    skills: ['Data Analysis', 'SQL', 'Communication'],
    accent: '#96728e',
  },
];

const extraCourseBlueprints = [
  {
    key: 'farhan-course-draft',
    instructor: INSTRUCTOR_ONE,
    title: 'Designing Accessible Web Forms',
    description: 'A focused course outline covering accessible form structure and validation.',
    price: 900,
    level: 'beginner',
    skills: ['HTML & CSS', 'UI/UX Design'],
    status: 'draft',
  },
  {
    key: 'farhan-course-review',
    instructor: INSTRUCTOR_ONE,
    title: 'Frontend State Management Patterns',
    description: 'A course awaiting the administrator review workflow.',
    price: 1350,
    level: 'intermediate',
    skills: ['React', 'TypeScript'],
    status: 'pending',
  },
  {
    key: 'farhan-course-rejected',
    instructor: INSTRUCTOR_ONE,
    title: 'Modern Browser Layout Techniques',
    description: 'A revised course outline for advanced layout work.',
    price: 1100,
    level: 'intermediate',
    skills: ['HTML & CSS', 'Tailwind CSS'],
    status: 'rejected',
    rejectionReason: 'Please add measurable learning outcomes and expand the lesson descriptions.',
  },
  {
    key: 'farhan-course-archived',
    instructor: INSTRUCTOR_ONE,
    title: 'Legacy jQuery Maintenance',
    description: 'An archived course retained for instructor history.',
    price: 700,
    level: 'advanced',
    skills: ['JavaScript', 'HTML & CSS'],
    status: 'archived',
  },
  {
    key: 'farhan-course-component-testing',
    instructor: INSTRUCTOR_ONE,
    title: 'Testing React Components with Confidence',
    description: 'Practice component tests, realistic interactions, and useful regression coverage.',
    price: 1250,
    level: 'intermediate',
    skills: ['React', 'JavaScript', 'Git'],
    status: 'published',
  },
  {
    key: 'farhan-course-accessibility-audits',
    instructor: INSTRUCTOR_ONE,
    title: 'Accessibility Audits for Web Products',
    description: 'Evaluate keyboard access, semantic structure, contrast, and accessible interaction flows.',
    price: 1450,
    level: 'intermediate',
    skills: ['HTML & CSS', 'UI/UX Design', 'JavaScript'],
    status: 'published',
  },
  {
    key: 'farhan-course-api-frontend',
    instructor: INSTRUCTOR_ONE,
    title: 'Connecting React Interfaces to APIs',
    description: 'Handle loading, error, and success states while integrating frontend features with REST APIs.',
    price: 1650,
    level: 'intermediate',
    skills: ['React', 'REST APIs', 'JavaScript'],
    status: 'approved',
  },
  {
    key: 'farhan-course-design-tokens',
    instructor: INSTRUCTOR_ONE,
    title: 'Design Tokens for Consistent Interfaces',
    description: 'Create reusable color, spacing, and typography decisions for maintainable product interfaces.',
    price: 1050,
    level: 'beginner',
    skills: ['UI/UX Design', 'Tailwind CSS', 'HTML & CSS'],
    status: 'approved',
  },
  {
    key: 'farhan-course-frontend-capstone',
    instructor: INSTRUCTOR_ONE,
    title: 'Frontend Product Capstone',
    description: 'Plan and build a polished interface feature with clear acceptance criteria and review notes.',
    price: 2200,
    level: 'advanced',
    skills: ['React', 'TypeScript', 'Communication'],
    status: 'draft',
  },
  {
    key: 'farhan-course-browser-debugging',
    instructor: INSTRUCTOR_ONE,
    title: 'Browser Debugging and Web Performance',
    description: 'Use browser tools to diagnose layout, network, and runtime issues in web applications.',
    price: 1350,
    level: 'intermediate',
    skills: ['JavaScript', 'HTML & CSS', 'Git'],
    status: 'pending',
  },
  {
    key: 'farhan-course-advanced-css',
    instructor: INSTRUCTOR_ONE,
    title: 'Advanced CSS Layout Systems',
    description: 'A focused revision of advanced grid, responsive layout, and maintainable CSS patterns.',
    price: 1550,
    level: 'advanced',
    skills: ['HTML & CSS', 'Tailwind CSS', 'UI/UX Design'],
    status: 'rejected',
    rejectionReason: 'Please add lesson-level outcomes and a practical assessment.',
  },
  {
    key: 'farhan-course-node-testing',
    instructor: INSTRUCTOR_ONE,
    title: 'Testing Node.js Services',
    description: 'Draft a practical sequence for testing service logic, API boundaries, and failure cases.',
    price: 1750,
    level: 'intermediate',
    skills: ['Node.js', 'Express.js', 'REST APIs'],
    status: 'published',
  },
  {
    key: 'tanvir-course-data-cleaning',
    instructor: INSTRUCTOR_TWO,
    title: 'Practical Data Cleaning with Python',
    description: 'Prepare inconsistent datasets with repeatable checks and clear transformation steps.',
    price: 1550,
    level: 'beginner',
    skills: ['Python', 'Data Analysis', 'Communication'],
    status: 'published',
  },
  {
    key: 'tanvir-course-sql-optimization',
    instructor: INSTRUCTOR_TWO,
    title: 'SQL Query Optimization Essentials',
    description: 'Read query plans, choose practical indexes, and improve common reporting queries.',
    price: 1850,
    level: 'intermediate',
    skills: ['SQL', 'PostgreSQL', 'Data Analysis'],
    status: 'published',
  },
  {
    key: 'tanvir-course-analytics-storytelling',
    instructor: INSTRUCTOR_TWO,
    title: 'Analytics Storytelling for Teams',
    description: 'Turn analysis into concise, evidence-based recommendations for product and business teams.',
    price: 1300,
    level: 'beginner',
    skills: ['Data Analysis', 'Communication', 'SQL'],
    status: 'published',
  },
  {
    key: 'tanvir-course-ml-evaluation',
    instructor: INSTRUCTOR_TWO,
    title: 'Evaluating Applied Machine Learning Models',
    description: 'Compare model baselines, interpret evaluation metrics, and communicate limitations responsibly.',
    price: 2450,
    level: 'advanced',
    skills: ['Machine Learning', 'Python', 'Data Analysis'],
    status: 'published',
  },
  {
    key: 'tanvir-course-dashboard-data',
    instructor: INSTRUCTOR_TWO,
    title: 'Building Reliable Reporting Datasets',
    description: 'Design dependable dataset refreshes, validation checks, and reporting handoffs.',
    price: 1750,
    level: 'intermediate',
    skills: ['SQL', 'PostgreSQL', 'Communication'],
    status: 'approved',
  },
  {
    key: 'tanvir-course-python-automation',
    instructor: INSTRUCTOR_TWO,
    title: 'Python Automation for Analysts',
    description: 'Automate repeatable file, data preparation, and quality-check tasks with Python.',
    price: 1600,
    level: 'intermediate',
    skills: ['Python', 'Data Analysis', 'Git'],
    status: 'approved',
  },
  {
    key: 'tanvir-course-cloud-data',
    instructor: INSTRUCTOR_TWO,
    title: 'Cloud Data Workflows with AWS',
    description: 'Survey practical cloud storage, deployment, and data workflow decisions for small teams.',
    price: 2650,
    level: 'advanced',
    skills: ['AWS', 'Docker', 'Python'],
    status: 'approved',
  },
  {
    key: 'tanvir-course-analytics-capstone',
    instructor: INSTRUCTOR_TWO,
    title: 'Data Analyst Portfolio Capstone',
    description: 'Draft a portfolio project that answers a measurable question with transparent analysis.',
    price: 2100,
    level: 'intermediate',
    skills: ['SQL', 'Python', 'Data Analysis'],
    status: 'draft',
  },
  {
    key: 'tanvir-course-warehouse-modeling',
    instructor: INSTRUCTOR_TWO,
    title: 'Data Warehouse Modeling Foundations',
    description: 'Develop a clear outline for dimensional models and dependable analytical datasets.',
    price: 2300,
    level: 'advanced',
    skills: ['SQL', 'PostgreSQL', 'Data Analysis'],
    status: 'draft',
  },
  {
    key: 'tanvir-course-data-quality',
    instructor: INSTRUCTOR_TWO,
    title: 'Data Quality Checks for Reporting',
    description: 'A reporting workflow submitted for instructor review with practical validation examples.',
    price: 1450,
    level: 'beginner',
    skills: ['SQL', 'Python', 'Communication'],
    status: 'pending',
  },
  {
    key: 'tanvir-course-ml-feature-work',
    instructor: INSTRUCTOR_TWO,
    title: 'Feature Preparation for ML Projects',
    description: 'A course proposal covering data preparation, repeatable experiments, and model inputs.',
    price: 2250,
    level: 'advanced',
    skills: ['Machine Learning', 'Python', 'Data Analysis'],
    status: 'pending',
  },
  {
    key: 'tanvir-course-legacy-sql',
    instructor: INSTRUCTOR_TWO,
    title: 'Legacy SQL Reporting Workflows',
    description: 'An archived course kept to demonstrate historical course management.',
    price: 950,
    level: 'intermediate',
    skills: ['SQL', 'PostgreSQL', 'Communication'],
    status: 'archived',
  },
  {
    key: 'tanvir-course-statistics',
    instructor: INSTRUCTOR_TWO,
    title: 'Statistics for Everyday Data Decisions',
    description: 'A revised course outline introducing practical statistical reasoning for analysts.',
    price: 1750,
    level: 'intermediate',
    skills: ['Data Analysis', 'Python', 'Communication'],
    status: 'rejected',
    rejectionReason: 'Please add a worked example and measurable learner outcomes.',
  },
];

function stableId(key) {
  return new mongoose.Types.ObjectId(
    crypto.createHash('sha256').update(`skillbridge-catalog:${key}`).digest('hex').slice(0, 24)
  );
}

function getManifest() {
  return mongoose.connection.collection('demo_seed_manifest');
}

async function recordInManifest(collection, recordId) {
  await getManifest().updateOne(
    { collection, recordId },
    { $setOnInsert: { collection, recordId, action: 'delete', recordedAt: new Date() } },
    { upsert: true }
  );
}

async function saveRecord(Model, key, fields) {
  const _id = stableId(key);
  let record = await Model.findById(_id);
  if (!record) {
    record = new Model({ _id, ...fields });
    try {
      await record.save();
    } catch (error) {
      if (error?.code !== 11000) throw error;
      record = await Model.findById(_id);
      if (!record) throw error;
    }
  }
  await recordInManifest(Model.collection.collectionName, record._id);
  return record;
}

async function ensurePersona(persona) {
  const _id = new mongoose.Types.ObjectId(persona.id);
  let user = await User.findById(_id);
  if (!user) {
    user = new User({
      _id,
      name: persona.name,
      email: persona.email,
      role: persona.role,
    });
    await user.save();
    await recordInManifest(User.collection.collectionName, user._id);
  }
  return user;
}

async function ensureReviewers() {
  const reviewers = [];
  for (const reviewer of REVIEWERS) {
    reviewers.push(await ensurePersona({
      ...reviewer,
      role: 'learner',
      company: '',
    }));
  }
  return reviewers;
}

function thumbnail(title, accent) {
  const safeTitle = title.replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><rect width="960" height="540" fill="#f7f2eb"/><circle cx="795" cy="85" r="190" fill="${accent}" opacity=".16"/><path d="M0 430 C240 360 450 540 960 350 V540 H0Z" fill="${accent}" opacity=".2"/><rect x="62" y="70" width="88" height="8" rx="4" fill="${accent}"/><text x="62" y="175" font-family="Arial,sans-serif" font-size="38" font-weight="700" fill="#24313b">${safeTitle}</text><text x="62" y="225" font-family="Arial,sans-serif" font-size="18" fill="#53616c">SkillBridge learning</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function buildSections(title) {
  return [
    {
      title: 'Core concepts and workflow',
      order: 0,
      lessons: [
        {
          title: `Getting started with ${title}`,
          type: 'text',
          textContent: `This lesson introduces the learning goals for ${title}, the tools used in the course, and a practical way to check your work.`,
          durationMinutes: 12,
          order: 0,
          isPreview: true,
        },
        {
          title: 'Plan a small, testable feature',
          type: 'text',
          textContent: 'Break the work into clear steps, identify the expected input and output, and record a short checklist before implementation.',
          durationMinutes: 18,
          order: 1,
          isPreview: false,
        },
      ],
    },
    {
      title: 'Build and review a practical example',
      order: 1,
      lessons: [
        {
          title: 'Implement the main workflow',
          type: 'text',
          textContent: 'Apply the course concepts to a compact example and review how each decision affects clarity, maintainability, and the learner experience.',
          durationMinutes: 22,
          order: 0,
          isPreview: false,
        },
        {
          title: 'Check results and next steps',
          type: 'text',
          textContent: 'Use a final checklist to validate the result, explain the trade-offs, and identify a sensible follow-up improvement.',
          durationMinutes: 14,
          order: 1,
          isPreview: false,
        },
      ],
    },
  ];
}

async function ensurePdf(cvPath) {
  if (fs.existsSync(cvPath)) return;
  fs.mkdirSync(path.dirname(cvPath), { recursive: true });
  await new Promise((resolve, reject) => {
    const document = new PDFDocument({ margin: 56 });
    const output = fs.createWriteStream(cvPath);
    document.pipe(output);
    document.fontSize(20).text('Arif Hasan', { continued: false });
    document.moveDown(0.4);
    document.fontSize(11).text('Frontend Developer');
    document.moveDown();
    document.fontSize(12).text('Professional summary', { underline: true });
    document.fontSize(10).text('Frontend developer with experience building accessible web interfaces and collaborating with product teams.');
    document.moveDown();
    document.fontSize(12).text('Core skills', { underline: true });
    document.fontSize(10).text('JavaScript, Git, HTML & CSS, React, communication, and product delivery.');
    document.moveDown();
    document.fontSize(12).text('Education and experience', { underline: true });
    document.fontSize(10).text('BSc in Computer Science. Contributed to responsive web products and internal reporting tools.');
    document.end();
    output.on('finish', resolve);
    output.on('error', reject);
  });
  await recordInManifest('files', cvPath);
}

async function createCoupon({
  key,
  code,
  scope,
  instructor = null,
  createdBy,
  discountValue,
  expiresAt,
  startsAt = new Date(Date.now() - 86400000),
  minPurchase = 0,
  applicableCourses = [],
  applicableTracks = [],
  applicablePlans = [],
  maxUses = null,
  usageCount = 0,
  perUserLimit = 1,
}) {
  return saveRecord(Coupon, key, {
    code,
    scope,
    instructor,
    createdBy,
    discountType: 'percent',
    discountValue,
    startsAt,
    expiresAt,
    minPurchase,
    applicableCourses,
    applicableTracks,
    applicablePlans,
    maxUses,
    usageLimit: maxUses,
    usageCount,
    everUsed: usageCount > 0,
    reservedCount: 0,
    perUserLimit,
    isActive: true,
  });
}

async function createCouponReservation(coupon, userId, payment) {
  const usage = await saveRecord(CouponUsage, `usage:${payment._id}:${coupon._id}`, {
    coupon: coupon._id,
    user: userId,
    payment: payment._id,
    status: 'reserved',
  });
  const userLimit = await CouponUserLimit.findOne({ coupon: coupon._id, user: userId });
  if (userLimit) {
    userLimit.reservedCount += 1;
    await userLimit.save();
    await recordInManifest(CouponUserLimit.collection.collectionName, userLimit._id);
  } else {
    await saveRecord(CouponUserLimit, `limit:${coupon._id}:${userId}`, {
      coupon: coupon._id,
      user: userId,
      usageCount: 0,
      reservedCount: 1,
    });
  }
  await Coupon.updateOne({ _id: coupon._id }, { $inc: { reservedCount: 1 } });
  return usage;
}

async function createPaidPayment({
  key,
  userId,
  course = null,
  track = null,
  couponCode = '',
  paidDaysAgo,
  status = 'success',
}) {
  const itemType = track ? 'careerTrack' : 'course';
  const unitPrice = Number(track?.price ?? course.price);
  const coupon = couponCode ? await Coupon.findOne({ code: couponCode }) : null;
  if (couponCode && !coupon) throw new Error(`Required coupon ${couponCode} is missing.`);
  const discountAmount = coupon
    ? roundBdt((unitPrice * coupon.discountValue) / 100)
    : 0;
  const amount = roundBdt(unitPrice - discountAmount);
  const paidAt = new Date(Date.now() - paidDaysAgo * 86400000);
  const snapshots = track
    ? await Promise.all(track.courses.map(async (courseId) => {
        const item = await Course.findById(courseId).select('title price isFree').lean();
        return { course: item._id, title: item.title, price: item.price, isFree: item.isFree };
      }))
    : [];
  const payment = await saveRecord(Payment, `payment:${key}`, {
    user: userId,
    itemType,
    itemId: track ? track._id : course._id,
    itemName: track ? track.title : course.title,
    bundleCourses: track ? track.courses : [],
    bundleCourseSnapshots: snapshots,
    unitPrice,
    amount,
    coupon: coupon?._id || null,
    discountAmount,
    currency: 'BDT',
    status,
    provider: 'stripe',
    stripeSessionId: '',
    gatewayInitState: 'initialized',
    gatewaySessionInitialized: true,
    gatewayValidationId: `pi_${stableId(`stripe-payment:${key}`).toString()}`,
    chargedAmount: Math.round((amount / Number(process.env.BDT_PER_USD || 120)) * 100),
    chargeCurrency: String(process.env.STRIPE_CURRENCY || 'usd').toLowerCase(),
    exchangeRate: Number(process.env.BDT_PER_USD || 120),
    transactionId: `SB26${stableId(`transaction:${key}`).toString().toUpperCase()}`,
    paidAt: status === 'success' ? paidAt : null,
    checkoutExpiresAt: status === 'pending' ? new Date(Date.now() - 2 * 86400000) : null,
    demo: true,
    createdAt: paidAt,
    updatedAt: paidAt,
  });

  if (coupon && status === 'success') await createCouponReservation(coupon, userId, payment);
  if (status === 'success') {
    await fulfillPayment(payment, null);
    await Earning.updateMany(
      { payment: payment._id },
      { $set: { demo: true, createdAt: paidAt, updatedAt: paidAt } }
    );
    await Enrollment.updateMany(
      { payment: payment._id },
      { $set: { demo: true, enrolledAt: paidAt, createdAt: paidAt, updatedAt: paidAt } }
    );
  }
  const earnings = await Earning.find({ payment: payment._id }).select('_id').lean();
  for (const earning of earnings) {
    await recordInManifest(Earning.collection.collectionName, earning._id);
  }
  const enrollments = await Enrollment.find({ payment: payment._id }).select('_id').lean();
  for (const enrollment of enrollments) {
    await recordInManifest(Enrollment.collection.collectionName, enrollment._id);
  }
  if (coupon) {
    const usage = await CouponUsage.findOne({ payment: payment._id });
    if (usage) await recordInManifest(CouponUsage.collection.collectionName, usage._id);
    const limit = await CouponUserLimit.findOne({ coupon: coupon._id, user: userId });
    if (limit) await recordInManifest(CouponUserLimit.collection.collectionName, limit._id);
  }
  return payment;
}

async function createReview(course, reviewer, index) {
  const review = await saveRecord(Review, `review:${course._id}:${reviewer._id}`, {
    targetType: 'course',
    targetId: course._id,
    reviewer: reviewer._id,
    reviewerName: reviewer.name,
    reviewerRole: 'learner',
    rating: [5, 4, 5, 4][index % 4],
    title: ['Clear explanations', 'Useful project structure', 'Good pace', 'Practical examples'][index % 4],
    comment: [
      'The lessons are well organized and easy to apply to a real project.',
      'I appreciated the practical examples and the clear explanations of each step.',
      'A helpful course with a good balance of concepts and hands-on work.',
      'The material was concise, relevant, and useful for my current learning goals.',
    ][index % 4],
  });
  return review;
}

async function printSummary() {
  const manifest = getManifest();
  const records = await manifest.find({}).toArray();
  const countFor = (collection) =>
    records.filter((record) => record.collection === collection).length;
  const personaIds = [
    ...DEV_PERSONAS.map((persona) => new mongoose.Types.ObjectId(persona.id)),
    ...REVIEWERS.map((reviewer) => new mongoose.Types.ObjectId(reviewer.id)),
  ];
  const summary = [
    { collection: 'users', count: await User.countDocuments({ _id: { $in: personaIds } }) },
    { collection: 'courses', count: countFor(Course.collection.collectionName) },
    { collection: 'tracks', count: countFor(CareerTrack.collection.collectionName) },
    { collection: 'coupons', count: countFor(Coupon.collection.collectionName) },
    { collection: 'jobs', count: countFor(JobPost.collection.collectionName) },
    { collection: 'enrollments', count: countFor(Enrollment.collection.collectionName) },
    { collection: 'payments', count: await Payment.countDocuments({ demo: true }) },
    { collection: 'payouts', count: await PayoutRequest.countDocuments({ demo: true }) },
  ];
  console.table(summary);
  console.log('Personas to log in with:');
  for (const persona of DEV_PERSONAS) {
    console.log(`- ${persona.name} · ${persona.role} · ${persona.email}`);
  }
}

async function seedDemoCatalog({ manageConnection = true } = {}) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Sample catalog seed is disabled in production.');
  }
  if (manageConnection) await connectDB();
  try {
    const existingSkills = await Skill.find({
      normalizedName: { $in: REQUIRED_SKILLS.map((name) => name.toLowerCase()) },
    }).select('_id name normalizedName slug category').lean();
    const skillsByName = new Map(existingSkills.map((skill) => [skill.normalizedName, skill]));
    const missingSkills = REQUIRED_SKILLS.filter((name) => !skillsByName.has(name.toLowerCase()));
    if (missingSkills.length) {
      throw new Error(`Required Skill documents are missing (not created by this seed): ${missingSkills.join(', ')}`);
    }

    const { cleanDemoCatalog } = require('./cleanDemoCatalog');
    await cleanDemoCatalog({ manageConnection: false });

    const personas = new Map();
    for (const persona of DEV_PERSONAS) {
      personas.set(persona.id, await ensurePersona(persona));
    }
    const reviewerUsers = await ensureReviewers();
    const learnerOne = personas.get(LEARNER_ONE);
    const learnerTwo = personas.get(LEARNER_TWO);
    const instructorOne = personas.get(INSTRUCTOR_ONE);
    const instructorTwo = personas.get(INSTRUCTOR_TWO);
    const admin = personas.get(DEV_PERSONAS.find((persona) => persona.role === 'admin').id);
    const recruiterOne = personas.get(RECRUITER_ONE);
    const recruiterTwo = personas.get(RECRUITER_TWO);

    const coursesByKey = new Map();
    for (const blueprint of courseBlueprints) {
      const instructor = blueprint.instructor === INSTRUCTOR_ONE ? instructorOne : instructorTwo;
      const couponText = blueprint.price > 0
        ? blueprint.instructor === INSTRUCTOR_ONE
          ? ' Use coupon GET10 for 10% off.'
          : ' Use coupon SAVE15 for 15% off.'
        : '';
      const course = await saveRecord(Course, `course:${blueprint.key}`, {
        title: blueprint.title,
        description: `${blueprint.description}${couponText}`,
        level: blueprint.level,
        skills: blueprint.skills.map((name) => skillsByName.get(name.toLowerCase())._id),
        instructor: instructor._id,
        instructorName: instructor.name.replace(/\s+\([^)]*\)$/, ''),
        instructorEmail: instructor.email,
        thumbnailUrl: thumbnail(blueprint.title, blueprint.accent),
        price: blueprint.price,
        isFree: blueprint.price === 0,
        sections: buildSections(blueprint.title),
        status: 'published',
        publishedAt: new Date(Date.now() - 50 * 86400000),
        approvedAt: new Date(Date.now() - 52 * 86400000),
      });
      coursesByKey.set(blueprint.key, course);
    }

    const extraCoursesByKey = new Map();
    for (const blueprint of extraCourseBlueprints) {
      const instructor = blueprint.instructor === INSTRUCTOR_ONE ? instructorOne : instructorTwo;
      const couponText = blueprint.price > 0
        ? ' Use coupon GET10 for 10% off.'
        : '';
      const course = await saveRecord(Course, `course:${blueprint.key}`, {
        title: blueprint.title,
        description: `${blueprint.description}${couponText}`,
        level: blueprint.level,
        skills: blueprint.skills.map((name) => skillsByName.get(name.toLowerCase())._id),
        instructor: instructor._id,
        instructorName: instructor.name.replace(/\s+\([^)]*\)$/, ''),
        instructorEmail: instructor.email,
        thumbnailUrl: thumbnail(blueprint.title, '#738394'),
        price: blueprint.price,
        isFree: false,
        sections: buildSections(blueprint.title),
        status: blueprint.status,
        rejectionReason: blueprint.rejectionReason || '',
        submittedAt: ['pending', 'approved', 'published', 'rejected'].includes(blueprint.status)
          ? new Date(Date.now() - 3 * 86400000)
          : null,
        approvedAt: ['approved', 'published'].includes(blueprint.status)
          ? new Date(Date.now() - 2 * 86400000)
          : null,
        publishedAt: blueprint.status === 'published'
          ? new Date(Date.now() - 2 * 86400000)
          : null,
      });
      extraCoursesByKey.set(blueprint.key, course);
    }

    const course = (key) => coursesByKey.get(key);
    const trackOne = await saveRecord(CareerTrack, 'track:farhan-frontend', {
      title: 'Frontend Developer Career Path',
      description: 'Build a practical foundation in modern interface development, from JavaScript fundamentals through typed React applications.',
      instructor: instructorOne._id,
      courses: [
        course('farhan-javascript-apps')._id,
        course('farhan-react-ui')._id,
        course('farhan-typescript')._id,
      ],
      targetRole: 'Junior Frontend Developer',
      price: 3100,
      isFree: false,
      status: 'published',
      approvedAt: new Date(Date.now() - 45 * 86400000),
    });
    const trackTwo = await saveRecord(CareerTrack, 'track:tanvir-data', {
      title: 'Data Analyst Career Path',
      description: 'Develop practical skills in Python, SQL, and relational data modeling for entry-level analytics roles.',
      instructor: instructorTwo._id,
      courses: [
        course('tanvir-python-analysis')._id,
        course('tanvir-sql-reporting')._id,
        course('tanvir-postgres')._id,
      ],
      targetRole: 'Junior Data Analyst',
      price: 3350,
      isFree: false,
      status: 'published',
      approvedAt: new Date(Date.now() - 43 * 86400000),
    });
    const trackBlueprints = [
      {
        key: 'farhan-full-stack',
        instructor: instructorOne,
        title: 'Full-Stack Web API Career Path',
        description: 'Build reliable API foundations and connect them to practical frontend features.',
        courses: ['farhan-node-api', 'farhan-course-node-testing', 'farhan-course-api-frontend'],
        targetRole: 'Full-Stack JavaScript Developer',
        price: 4200,
        status: 'published',
      },
      {
        key: 'farhan-accessible-interfaces',
        instructor: instructorOne,
        title: 'Accessible Interface Engineer Path',
        description: 'Create inclusive interfaces with accessible structure, reusable components, and thoughtful testing.',
        courses: ['farhan-course-accessibility-audits', 'farhan-course-component-testing', 'farhan-course-design-tokens'],
        targetRole: 'Frontend Accessibility Developer',
        price: 3750,
        status: 'published',
      },
      {
        key: 'farhan-ui-portfolio-draft',
        instructor: instructorOne,
        title: 'UI Engineering Portfolio Track',
        description: 'A draft learning path for building a review-ready interface engineering portfolio.',
        courses: ['farhan-react-ui', 'farhan-course-frontend-capstone', 'farhan-course-advanced-css'],
        targetRole: 'UI Engineer',
        price: 3900,
        status: 'draft',
      },
      {
        key: 'farhan-architecture-draft',
        instructor: instructorOne,
        title: 'Modern Frontend Architecture Track',
        description: 'A draft sequence covering typed interfaces, browser debugging, and maintainable application structure.',
        courses: ['farhan-typescript', 'farhan-course-browser-debugging', 'farhan-course-review'],
        targetRole: 'Frontend Engineer',
        price: 4100,
        status: 'draft',
      },
      {
        key: 'tanvir-applied-analytics',
        instructor: instructorTwo,
        title: 'Applied Data Analytics Career Path',
        description: 'Develop practical Python, SQL, and communication skills for entry-level analytics work.',
        courses: ['tanvir-python-analysis', 'tanvir-course-data-cleaning', 'tanvir-course-analytics-storytelling'],
        targetRole: 'Data Analyst',
        price: 3650,
        status: 'published',
      },
      {
        key: 'tanvir-ml-cloud',
        instructor: instructorTwo,
        title: 'Machine Learning and Cloud Data Path',
        description: 'Combine model evaluation, cloud deployment, and data analysis for applied ML roles.',
        courses: ['tanvir-machine-learning', 'tanvir-cloud-deploy', 'tanvir-course-ml-evaluation'],
        targetRole: 'Applied Machine Learning Associate',
        price: 4950,
        status: 'published',
      },
      {
        key: 'tanvir-reporting-draft',
        instructor: instructorTwo,
        title: 'Business Reporting Specialist Track',
        description: 'A draft track outline for dependable reporting, data quality, and analyst communication.',
        courses: ['tanvir-sql-reporting', 'tanvir-course-data-quality', 'tanvir-course-analytics-capstone'],
        targetRole: 'Reporting Analyst',
        price: 3500,
        status: 'draft',
      },
      {
        key: 'tanvir-data-platform-draft',
        instructor: instructorTwo,
        title: 'Data Platform Foundations Track',
        description: 'A draft progression through relational modeling, warehouse design, and cloud workflows.',
        courses: ['tanvir-postgres', 'tanvir-course-warehouse-modeling', 'tanvir-course-cloud-data'],
        targetRole: 'Junior Data Engineer',
        price: 4300,
        status: 'draft',
      },
    ];
    const additionalTracks = new Map();
    for (const blueprint of trackBlueprints) {
      const track = await saveRecord(CareerTrack, `track:${blueprint.key}`, {
        title: blueprint.title,
        description: blueprint.description,
        instructor: blueprint.instructor._id,
        courses: blueprint.courses.map((key) =>
          course(key) || extraCoursesByKey.get(key)
        ).map((item) => {
          if (!item) throw new Error(`Career track ${blueprint.key} references a missing course.`);
          return item._id;
        }),
        targetRole: blueprint.targetRole,
        price: blueprint.price,
        isFree: false,
        status: blueprint.status,
        approvedAt: blueprint.status === 'published' ? new Date(Date.now() - 2 * 86400000) : null,
      });
      additionalTracks.set(blueprint.key, track);
    }

    const paidOneCourses = courseBlueprints
      .filter((item) => item.instructor === INSTRUCTOR_ONE && item.price > 0)
      .map((item) => course(item.key)._id);
    const paidTwoCourses = courseBlueprints
      .filter((item) => item.instructor === INSTRUCTOR_TWO && item.price > 0)
      .map((item) => course(item.key)._id);
    const couponExpiry = new Date(Date.now() + 365 * 86400000);
    const couponStart = new Date(Date.now() - 86400000);
    const coupons = new Map();
    coupons.set('GET10', await createCoupon({
      key: 'coupon:get10',
      code: 'GET10',
      scope: 'instructor',
      instructor: instructorOne._id,
      createdBy: instructorOne._id,
      discountValue: 10,
      expiresAt: couponExpiry,
      startsAt: couponStart,
      applicableCourses: paidOneCourses,
      applicableTracks: [trackOne._id],
      perUserLimit: 5,
    }));
    coupons.set('SAVE15', await createCoupon({
      key: 'coupon:save15',
      code: 'SAVE15',
      scope: 'instructor',
      instructor: instructorTwo._id,
      createdBy: instructorTwo._id,
      discountValue: 15,
      expiresAt: couponExpiry,
      startsAt: couponStart,
      applicableCourses: paidTwoCourses,
      perUserLimit: 5,
    }));
    coupons.set('PREMIUM20', await createCoupon({
      key: 'coupon:premium20',
      code: 'PREMIUM20',
      scope: 'platform',
      createdBy: admin._id,
      discountValue: 20,
      expiresAt: couponExpiry,
      startsAt: couponStart,
      applicablePlans: ['monthly', 'yearly'],
      perUserLimit: 2,
    }));
    coupons.set('EXPIRED5', await createCoupon({
      key: 'coupon:expired5',
      code: 'EXPIRED5',
      scope: 'instructor',
      instructor: instructorOne._id,
      createdBy: instructorOne._id,
      discountValue: 5,
      startsAt: new Date(Date.now() - 30 * 86400000),
      expiresAt: new Date(Date.now() - 86400000),
      applicableCourses: paidOneCourses,
    }));
    coupons.set('SOON10', await createCoupon({
      key: 'coupon:soon10',
      code: 'SOON10',
      scope: 'instructor',
      instructor: instructorOne._id,
      createdBy: instructorOne._id,
      discountValue: 10,
      startsAt: new Date(Date.now() + 7 * 86400000),
      expiresAt: couponExpiry,
      applicableCourses: paidOneCourses,
    }));
    coupons.set('USEDUP', await createCoupon({
      key: 'coupon:usedup',
      code: 'USEDUP',
      scope: 'instructor',
      instructor: instructorOne._id,
      createdBy: instructorOne._id,
      discountValue: 5,
      startsAt: couponStart,
      expiresAt: couponExpiry,
      applicableCourses: paidOneCourses,
      maxUses: 1,
      usageCount: 1,
    }));
    coupons.set('ONCE5', await createCoupon({
      key: 'coupon:once5',
      code: 'ONCE5',
      scope: 'instructor',
      instructor: instructorOne._id,
      createdBy: instructorOne._id,
      discountValue: 5,
      startsAt: couponStart,
      expiresAt: couponExpiry,
      applicableCourses: paidOneCourses,
      perUserLimit: 1,
    }));
    coupons.set('MIN500', await createCoupon({
      key: 'coupon:min500',
      code: 'MIN500',
      scope: 'instructor',
      instructor: instructorOne._id,
      createdBy: instructorOne._id,
      discountValue: 5,
      startsAt: couponStart,
      expiresAt: couponExpiry,
      minPurchase: 500,
      applicableCourses: [course('farhan-low-price')._id],
    }));

    const cvPath = path.join(getUploadDir(), 'arif-hasan-profile.pdf');
    await ensurePdf(cvPath);
    const cv = await saveRecord(CV, 'cv:arif-hasan', {
      userId: String(learnerOne._id),
      fileName: 'arif-hasan-profile.pdf',
      originalName: 'Arif Hasan - Frontend Developer CV.pdf',
      filePath: cvPath,
      storedFileName: 'arif-hasan-profile.pdf',
      fileType: 'pdf',
      fileSize: fs.statSync(cvPath).size,
      extractedText: 'Frontend developer with experience in JavaScript, HTML and CSS, Git, and product collaboration.',
      extractionStatus: 'extracted',
      isActive: true,
      targetRole: 'Frontend Developer',
      skills: [
        { name: 'JavaScript', level: 'Intermediate' },
        { name: 'Git', level: 'Intermediate' },
        { name: 'HTML & CSS', level: 'Intermediate' },
      ],
      version: 1,
    });
    const cvSuggestions = ['React', 'Python', 'SQL'].map((name) => {
      const skill = skillsByName.get(name.toLowerCase());
      return {
        name: skill.name,
        slug: skill.slug,
        skillId: skill._id,
        category: skill.category,
        reason: `This skill appears in roles aligned with ${name === 'React' ? 'frontend development' : name === 'Python' ? 'data analysis' : 'reporting'}.`,
      };
    });
    await saveRecord(CVAnalysis, 'cv-analysis:arif-hasan', {
      userId: String(learnerOne._id),
      cvId: cv._id,
      cvName: 'Arif Hasan - Frontend Developer CV',
      cvVersion: 1,
      targetRole: 'Frontend Developer',
      language: 'en',
      overallScore: 76,
      breakdown: { formatting: 80, clarity: 74, impact: 69, skills: 78, atsFriendliness: 79 },
      summary: 'A clear foundation in frontend development with room to strengthen typed interfaces and practical project outcomes.',
      suggestions: [],
      suggestedSkills: cvSuggestions,
      planAtScan: 'free',
      demo: true,
      modelUsed: 'gpt-4o-mini',
      createdAt: new Date(Date.now() - 25 * 86400000),
      updatedAt: new Date(Date.now() - 25 * 86400000),
    });

    const jobBlueprints = [
      { title: 'Junior React Developer', recruiter: recruiterOne, companyName: 'Dhaka Digital Studio', location: 'Dhaka', salaryMin: 45000, salaryMax: 65000, jobType: 'full-time', required: ['React', 'JavaScript'], nice: ['TypeScript', 'Git'] },
      { title: 'Node.js API Engineer', recruiter: recruiterTwo, companyName: 'Meghna Software', location: 'Remote', salaryMin: 60000, salaryMax: 90000, jobType: 'remote', required: ['Node.js', 'Express.js', 'REST APIs'], nice: ['MongoDB', 'Docker'] },
      { title: 'Associate Data Analyst', recruiter: recruiterOne, companyName: 'Bay Analytics', location: 'Chattogram', salaryMin: 40000, salaryMax: 60000, jobType: 'full-time', required: ['Python', 'SQL', 'Data Analysis'], nice: ['Communication', 'PostgreSQL'] },
      { title: 'Reporting Analyst', recruiter: recruiterTwo, companyName: 'Northstar Commerce', location: 'Dhaka', salaryMin: 50000, salaryMax: 75000, jobType: 'full-time', required: ['SQL', 'PostgreSQL'], nice: ['Python', 'Data Analysis'] },
      { title: 'Machine Learning Associate', recruiter: recruiterOne, companyName: 'Delta Research', location: 'Remote', salaryMin: 70000, salaryMax: 110000, jobType: 'remote', required: ['Python', 'Machine Learning'], nice: ['SQL', 'Data Analysis'] },
      { title: 'Frontend Engineer', recruiter: recruiterTwo, companyName: 'Riverbank Technologies', location: 'Dhaka', salaryMin: 55000, salaryMax: 85000, jobType: 'full-time', required: ['React', 'TypeScript', 'Tailwind CSS'], nice: ['Git', 'UI/UX Design'] },
      { title: 'Cloud Application Associate', recruiter: recruiterOne, companyName: 'Eastern Systems', location: 'Chattogram', salaryMin: 65000, salaryMax: 95000, jobType: 'contract', required: ['Docker', 'AWS'], nice: ['Node.js', 'REST APIs'] },
      { title: 'Product Interface Designer', recruiter: recruiterTwo, companyName: 'Canvas Product Co.', location: 'Remote', salaryMin: 50000, salaryMax: 80000, jobType: 'remote', required: ['UI/UX Design', 'HTML & CSS'], nice: ['Communication', 'React'] },
      { title: 'Full-Stack JavaScript Developer', recruiter: recruiterOne, companyName: 'Greenline Apps', location: 'Dhaka', salaryMin: 65000, salaryMax: 100000, jobType: 'full-time', required: ['React', 'Node.js', 'MongoDB'], nice: ['TypeScript', 'Git'] },
    ];
    const jobs = [];
    for (const [index, job] of jobBlueprints.entries()) {
      jobs.push(await saveRecord(JobPost, `job:${index + 1}`, {
        recruiter: job.recruiter._id,
        recruiterName: job.recruiter.name.replace(/\s+\([^)]*\)$/, ''),
        companyName: job.companyName,
        title: job.title,
        description: `${job.title} role with a collaborative product team. You will contribute to production work, review implementation choices, and communicate progress with colleagues.`,
        salaryMin: job.salaryMin,
        salaryMax: job.salaryMax,
        currency: 'BDT',
        location: job.location,
        jobType: job.jobType,
        deadline: new Date(Date.now() + (24 + index) * 86400000),
        requiredSkills: job.required.map((name) => skillsByName.get(name.toLowerCase())._id),
        niceToHaveSkills: job.nice.map((name) => skillsByName.get(name.toLowerCase())._id),
        status: 'open',
        source: 'recruiter',
      }));
    }

    const firstPaidCourse = course('farhan-react-ui');
    const m3Seed = await seedM3({
      manageConnection: false,
      courseId: firstPaidCourse._id,
      learnerIds: [learnerOne._id, reviewerUsers[0]._id],
      couponCode: 'ONCE5',
    });
    const m3Payment = await Payment.findOne({ transactionId: 'SB26RCPT000001' });
    if (!m3Payment) throw new Error('The receipt payment was not created by the Module 3 seed helper.');
    for (const paymentId of m3Seed.paymentIds || [m3Payment._id]) {
      const seededPayment = await Payment.findById(paymentId).select('_id').lean();
      if (!seededPayment) continue;
      await recordInManifest(Payment.collection.collectionName, seededPayment._id);
      for (const item of await Enrollment.find({ payment: seededPayment._id }).select('_id').lean()) {
        await recordInManifest(Enrollment.collection.collectionName, item._id);
      }
      for (const item of await Earning.find({ payment: seededPayment._id }).select('_id').lean()) {
        await recordInManifest(Earning.collection.collectionName, item._id);
      }
    }
    for (const item of await CouponUsage.find({ payment: m3Payment._id }).select('_id').lean()) {
      await recordInManifest(CouponUsage.collection.collectionName, item._id);
    }
    const m3Limit = await CouponUserLimit.findOne({
      coupon: coupons.get('ONCE5')._id,
      user: learnerOne._id,
    });
    if (m3Limit) {
      await recordInManifest(CouponUserLimit.collection.collectionName, m3Limit._id);
    }
    for (const payout of await PayoutRequest.find({ instructor: instructorOne._id, demo: true }).select('_id').lean()) {
      await recordInManifest(PayoutRequest.collection.collectionName, payout._id);
    }
    for (const outcome of await DemoHiringOutcome.find({ demo: true }).select('_id').lean()) {
      await recordInManifest(DemoHiringOutcome.collection.collectionName, outcome._id);
    }

    const freeEnrollment = await saveRecord(Enrollment, 'enrollment:arif-free-course', {
      learner: learnerOne._id,
      course: course('farhan-html-free')._id,
      careerTrack: null,
      payment: null,
      status: 'active',
      enrolledAt: new Date(Date.now() - 34 * 86400000),
      progressPercent: 15,
      demo: true,
      createdAt: new Date(Date.now() - 34 * 86400000),
      updatedAt: new Date(),
    });
    const trackEnrollment = await saveRecord(Enrollment, 'enrollment:arif-track-course', {
      learner: learnerOne._id,
      course: course('farhan-typescript')._id,
      careerTrack: trackOne._id,
      payment: null,
      status: 'completed',
      enrolledAt: new Date(Date.now() - 48 * 86400000),
      completedAt: new Date(Date.now() - 30 * 86400000),
      progressPercent: 100,
      demo: true,
      createdAt: new Date(Date.now() - 48 * 86400000),
      updatedAt: new Date(Date.now() - 30 * 86400000),
    });
    void freeEnrollment;
    void trackEnrollment;

    const paidTrack = await createPaidPayment({
      key: 'reviewer-frontend-track',
      userId: reviewerUsers[1]._id,
      track: trackOne,
      couponCode: 'GET10',
      paidDaysAgo: 37,
    });
    const instructorOneCoursePayment = await createPaidPayment({
      key: 'reviewer-typescript-course',
      userId: reviewerUsers[2]._id,
      course: course('farhan-typescript'),
      couponCode: 'GET10',
      paidDaysAgo: 48,
    });
    const instructorTwoCoursePayment = await createPaidPayment({
      key: 'reviewer-sql-course',
      userId: reviewerUsers[3]._id,
      course: course('tanvir-sql-reporting'),
      couponCode: 'SAVE15',
      paidDaysAgo: 19,
    });
    const instructorTwoMlPayment = await createPaidPayment({
      key: 'reviewer-tanvir-ml-course',
      userId: reviewerUsers[0]._id,
      course: course('tanvir-machine-learning'),
      paidDaysAgo: 12,
    });
    const instructorTwoCloudPayment = await createPaidPayment({
      key: 'reviewer-tanvir-cloud-course',
      userId: reviewerUsers[1]._id,
      course: course('tanvir-cloud-deploy'),
      paidDaysAgo: 8,
    });
    const refundedPayment = await createPaidPayment({
      key: 'reviewer-postgres-refund',
      userId: reviewerUsers[0]._id,
      course: course('tanvir-postgres'),
      paidDaysAgo: 56,
    });
    refundedPayment.status = 'refunded';
    await refundedPayment.save();
    await reversePaymentEarnings(refundedPayment._id, null);
    await Enrollment.updateMany(
      { payment: refundedPayment._id },
      { $set: { status: 'refunded', progressPercent: 0, completedAt: null } }
    );
    await createPaidPayment({
      key: 'learner-two-expired-pending',
      userId: learnerTwo._id,
      course: course('farhan-javascript-apps'),
      paidDaysAgo: 53,
      status: 'pending',
    });
    void paidTrack;
    void instructorOneCoursePayment;
    void instructorTwoCoursePayment;
    void instructorTwoMlPayment;
    void instructorTwoCloudPayment;

    const learnerTrackProgress = [
      {
        learner: learnerOne,
        track: trackOne,
        courses: [
          { course: course('farhan-javascript-apps'), progressPercent: 40 },
          { course: course('farhan-react-ui'), progressPercent: 100 },
          { course: course('farhan-typescript'), progressPercent: 100 },
        ],
      },
      {
        learner: learnerOne,
        track: trackTwo,
        courses: [
          { course: course('tanvir-python-analysis'), progressPercent: 100 },
          { course: course('tanvir-sql-reporting'), progressPercent: 40 },
          { course: course('tanvir-postgres'), progressPercent: 0 },
        ],
      },
      {
        learner: learnerTwo,
        track: trackOne,
        courses: [
          { course: course('farhan-javascript-apps'), progressPercent: 40 },
          { course: course('farhan-react-ui'), progressPercent: 20 },
          { course: course('farhan-typescript'), progressPercent: 0 },
        ],
      },
      {
        learner: learnerTwo,
        track: trackTwo,
        courses: [
          { course: course('tanvir-python-analysis'), progressPercent: 50 },
          { course: course('tanvir-sql-reporting'), progressPercent: 100 },
          { course: course('tanvir-postgres'), progressPercent: 0 },
        ],
      },
    ];
    for (const plan of learnerTrackProgress) {
      for (const [index, item] of plan.courses.entries()) {
        const enrolledAt = new Date(Date.now() - (30 - index * 4) * 86400000);
        const completed = item.progressPercent === 100;
        const enrollment = await Enrollment.findOneAndUpdate(
          { learner: plan.learner._id, course: item.course._id },
          {
            $set: {
              careerTrack: plan.track._id,
              status: completed ? 'completed' : 'active',
              progressPercent: item.progressPercent,
              completedAt: completed ? new Date(Date.now() - 5 * 86400000) : null,
              demo: true,
            },
            $setOnInsert: { enrolledAt },
          },
          { upsert: true, new: true, runValidators: true }
        );
        await recordInManifest(Enrollment.collection.collectionName, enrollment._id);
      }
    }

    const onceCoupon = coupons.get('ONCE5');
    const m3CouponUsage = await CouponUsage.findOne({ payment: m3Payment._id, coupon: onceCoupon._id });
    if (!m3CouponUsage) throw new Error('The one-use coupon was not redeemed by the receipt payment.');

    const reviewerAssignments = [
      ['farhan-react-ui', 0],
      ['farhan-node-api', 1],
      ['tanvir-python-analysis', 2],
      ['tanvir-sql-reporting', 3],
    ];
    for (const [courseKey, offset] of reviewerAssignments) {
      for (let index = 0; index < reviewerUsers.length; index += 1) {
        await createReview(course(courseKey), reviewerUsers[(index + offset) % reviewerUsers.length], index);
      }
    }

    const outcomes = [
      { learner: reviewerUsers[2]._id, course: course('farhan-typescript')._id, status: 'hired', daysAgo: 7 },
      { learner: reviewerUsers[3]._id, course: course('tanvir-sql-reporting')._id, status: 'interviewed', daysAgo: 5 },
      { learner: learnerOne._id, course: firstPaidCourse._id, status: 'hired', daysAgo: 6 },
    ];
    for (const [index, outcome] of outcomes.entries()) {
      await saveRecord(DemoHiringOutcome, `hiring:${index + 1}`, {
        demo: true,
        learner: outcome.learner,
        course: outcome.course,
        status: outcome.status,
        outcomeDate: new Date(Date.now() - outcome.daysAgo * 86400000),
      });
    }

    const paidEnrollment = await Enrollment.findOne({
      learner: learnerOne._id,
      course: firstPaidCourse._id,
      payment: m3Payment._id,
    });
    if (!paidEnrollment || paidEnrollment.status !== 'completed' || paidEnrollment.progressPercent !== 100) {
      throw new Error('Learner completion was not prepared as expected.');
    }

    await printSummary();
    console.log('Sample catalog seed completed. Use the listed local personas to sign in.');
  } finally {
    if (manageConnection) await disconnectDB();
  }
}

if (require.main === module) {
  seedDemoCatalog().catch(async (error) => {
    console.error('Sample catalog seed failed:', error.message);
    try { await disconnectDB(); } catch {}
    process.exit(1);
  });
}

module.exports = { seedDemoCatalog, stableId, courseBlueprints, extraCourseBlueprints };
