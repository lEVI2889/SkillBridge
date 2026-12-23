const Certificate = require('../models/Certificate');
const User = require('../models/User');
const {
  generateCertificatePdfBuffer,
  getVerificationUrl,
} = require('../services/certificatePdf');

function serializePublicCertificate(certificate, learnerUser = null) {
  return {
    certificateCode: certificate.certificateCode,
    learnerName: certificate.learnerName,
    learnerPublicSlug:
      learnerUser && learnerUser.isProfilePublic && learnerUser.publicSlug
        ? learnerUser.publicSlug
        : null,
    courseId: String(certificate.course),
    courseTitle: certificate.courseTitle,
    courseLevel: certificate.courseLevel || '',
    instructorName: certificate.instructorName || 'SkillBridge Instructor',
    skillsAwarded: (certificate.skillsAwarded || []).map((s) => ({
      name: s.name,
      slug: s.slug,
    })),
    scorePercent: certificate.scorePercent,
    passScorePercent: certificate.passScorePercent,
    issuedAt: certificate.issuedAt,
    verificationUrl: getVerificationUrl(certificate.certificateCode),
  };
}

async function listMine(req, res) {
  const certificates = await Certificate.find({ learner: req.user.id })
    .sort({ issuedAt: -1 })
    .lean();
  const user = await User.findById(req.user.id).select('publicSlug isProfilePublic').lean();
  res.json({
    certificates: certificates.map((cert) => serializePublicCertificate(cert, user)),
  });
}

async function verifyCertificate(req, res) {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!code) {
    return res.status(400).json({ message: 'Certificate code is required.' });
  }
  const certificate = await Certificate.findOne({ certificateCode: code }).lean();
  if (!certificate) {
    return res.status(404).json({
      valid: false,
      message: 'Certificate not found. Double-check the verification code.',
    });
  }
  const learnerUser = await User.findById(certificate.learner)
    .select('publicSlug isProfilePublic')
    .lean();

  return res.json({
    valid: true,
    certificate: serializePublicCertificate(certificate, learnerUser),
  });
}

async function downloadCertificatePdf(req, res) {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!code) {
    return res.status(400).json({ message: 'Certificate code is required.' });
  }
  const certificate = await Certificate.findOne({ certificateCode: code }).lean();
  if (!certificate) {
    return res.status(404).json({ message: 'Certificate not found.' });
  }

  const pdfBuffer = await generateCertificatePdfBuffer(certificate);
  const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
  const safeFilename = `SkillBridge-Certificate-${certificate.certificateCode}.pdf`;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeFilename}"`);
  res.setHeader('Content-Length', pdfBuffer.length);
  return res.send(pdfBuffer);
}

module.exports = {
  listMine,
  verifyCertificate,
  downloadCertificatePdf,
};