const User = require('../models/User');
const Certificate = require('../models/Certificate');
const {
  isValidPublicSlug,
  generateUniquePublicSlug,
  getOrCreateLearnerUser,
} = require('../utils/learningHelpers');
const { getVerificationUrl } = require('../services/certificatePdf');

function getPublicProfileUrl(slug) {
  if (!slug) return null;
  const origin = String(process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/+$/, '');
  return `${origin}/profile/${encodeURIComponent(slug)}`;
}

async function serializeProfilePayload(user) {
  const certificates = await Certificate.find({ learner: user._id })
    .sort({ issuedAt: -1 })
    .lean();
  const certCodeById = new Map(certificates.map((c) => [String(c._id), c.certificateCode]));

  return {
    name: user.name || '',
    headline: user.headline || '',
    bio: user.bio || '',
    publicSlug: user.publicSlug || '',
    isProfilePublic: Boolean(user.isProfilePublic),
    publicUrl: user.isProfilePublic && user.publicSlug ? getPublicProfileUrl(user.publicSlug) : null,
    verifiedSkills: (user.verifiedSkills || []).map((s) => ({
      name: s.name,
      slug: s.slug,
      normalizedName: s.normalizedName,
      scorePercent: s.scorePercent,
      verifiedAt: s.verifiedAt,
      certificateCode: certCodeById.get(String(s.certificate)) || null,
    })),
    certificates: certificates.map((cert) => ({
      certificateCode: cert.certificateCode,
      courseTitle: cert.courseTitle,
      courseLevel: cert.courseLevel || '',
      instructorName: cert.instructorName || 'SkillBridge Instructor',
      scorePercent: cert.scorePercent,
      issuedAt: cert.issuedAt,
      skillsAwarded: (cert.skillsAwarded || []).map((s) => ({
        name: s.name,
        slug: s.slug,
      })),
      verificationUrl: getVerificationUrl(cert.certificateCode),
    })),
  };
}

async function getMyProfile(req, res) {
  const user = await getOrCreateLearnerUser(req.user);
  if (!user) {
    return res.status(404).json({ message: 'User profile not found.' });
  }
  const profile = await serializeProfilePayload(user);
  return res.json({ profile });
}

async function updateMyProfile(req, res) {
  const user = await getOrCreateLearnerUser(req.user);
  if (!user) {
    return res.status(404).json({ message: 'User profile not found.' });
  }

  if (req.body.name !== undefined) {
    user.name = String(req.body.name || '').trim().slice(0, 160);
  }
  if (req.body.headline !== undefined) {
    user.headline = String(req.body.headline || '').trim().slice(0, 160);
  }
  if (req.body.bio !== undefined) {
    user.bio = String(req.body.bio || '').trim().slice(0, 1000);
  }
  if (req.body.publicSlug !== undefined && String(req.body.publicSlug).trim() !== '') {
    const slug = String(req.body.publicSlug).trim().toLowerCase();
    if (!isValidPublicSlug(slug)) {
      return res.status(400).json({
        message: 'Public URL slug must be 3–60 characters using lowercase letters, numbers, and hyphens.',
      });
    }
    const existing = await User.exists({ publicSlug: slug, _id: { $ne: user._id } });
    if (existing) {
      return res.status(409).json({ message: 'That public profile URL is already taken.' });
    }
    user.publicSlug = slug;
  }
  if (req.body.isProfilePublic !== undefined) {
    if (typeof req.body.isProfilePublic !== 'boolean') {
      return res.status(400).json({ message: 'isProfilePublic must be a boolean.' });
    }
    user.isProfilePublic = req.body.isProfilePublic;
    if (user.isProfilePublic && !user.publicSlug) {
      user.publicSlug = await generateUniquePublicSlug(user.name || req.user.name, user._id);
    }
  }

  await user.save();
  const profile = await serializeProfilePayload(user);
  return res.json({ profile });
}

async function getPublicProfile(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!slug) {
    return res.status(400).json({ message: 'Profile slug is required.' });
  }
  const user = await User.findOne({ publicSlug: slug, isProfilePublic: true }).lean();
  if (!user) {
    return res.status(404).json({ message: 'Public profile not found or is set to private.' });
  }
  const profile = await serializeProfilePayload(user);
  return res.json({ profile });
}

module.exports = {
  getMyProfile,
  updateMyProfile,
  getPublicProfile,
};