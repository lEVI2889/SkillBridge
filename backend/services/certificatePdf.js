const QRCode = require('qrcode');

async function loadPdfKit() {
  const mod = await import('pdfkit');
  return mod.default || mod;
}

function getVerificationUrl(certificateCode) {
  const origin = String(process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(/\/+$/, '');
  return `${origin}/verify/${encodeURIComponent(certificateCode)}`;
}

async function generateCertificatePdfBuffer(certificate) {
  const PDFDocument = await loadPdfKit();
  const verifyUrl = getVerificationUrl(certificate.certificateCode);
  const qrBuffer = await QRCode.toBuffer(verifyUrl, {
    type: 'png',
    width: 180,
    margin: 1,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 0,
      info: {
        Title: `SkillBridge Certificate - ${certificate.certificateCode}`,
        Author: 'SkillBridge',
        Subject: `Course Completion Certificate: ${certificate.courseTitle}`,
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const w = doc.page.width;
    const h = doc.page.height;

    // Background & decorative borders
    doc.rect(0, 0, w, h).fill('#FAFBF9');
    doc.rect(22, 22, w - 44, h - 44).lineWidth(2).stroke('#0D9488');
    doc.rect(32, 32, w - 64, h - 64).lineWidth(0.75).stroke('#94A3B8');
    doc.rect(22, 22, 12, h - 44).fill('#0D9488');
    doc.rect(34, 22, 4, h - 44).fill('#F43F5E');

    // Header
    doc
      .fillColor('#0D9488')
      .font('Helvetica-Bold')
      .fontSize(14)
      .text('SKILLBRIDGE', 60, 62, { align: 'center', width: w - 120, characterSpacing: 3 });

    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(30)
      .text('CERTIFICATE OF COMPLETION', 60, 92, { align: 'center', width: w - 120 });

    doc
      .moveTo(w / 2 - 90, 136)
      .lineTo(w / 2 + 90, 136)
      .lineWidth(2)
      .stroke('#F43F5E');

    // Recipient
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(13)
      .text('This is to certify that', 60, 158, { align: 'center', width: w - 120 });

    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(32)
      .text(String(certificate.learnerName || 'SkillBridge Learner'), 72, 184, {
        align: 'center',
        width: w - 144,
        height: 44,
        ellipsis: true,
      });

    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(13)
      .text(
        'has completed all course lessons and passed the timed skill assessment for',
        60,
        240,
        { align: 'center', width: w - 120 }
      );

    // Course title
    doc
      .fillColor('#0F766E')
      .font('Helvetica-Bold')
      .fontSize(22)
      .text(String(certificate.courseTitle || 'SkillBridge Course'), 76, 268, {
        align: 'center',
        width: w - 152,
        height: 58,
        ellipsis: true,
      });

    // Score & metadata line
    const issuedDate = new Date(certificate.issuedAt || Date.now()).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const instructorText = certificate.instructorName || 'SkillBridge Instructor';
    const metaText = `Assessment Score: ${certificate.scorePercent}%   •   Instructor: ${instructorText}   •   Issued: ${issuedDate}`;
    doc
      .fillColor('#334155')
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .text(metaText, 60, 338, { align: 'center', width: w - 120 });

    // Verified skills
    const skillNames = (certificate.skillsAwarded || []).map((s) => s.name).filter(Boolean);
    if (skillNames.length) {
      doc
        .fillColor('#64748B')
        .font('Helvetica-Bold')
        .fontSize(10)
        .text('VERIFIED SKILLS AWARDED', 60, 378, {
          align: 'center',
          width: w - 120,
          characterSpacing: 1.5,
        });

      doc
        .fillColor('#0F172A')
        .font('Helvetica')
        .fontSize(12)
        .text(skillNames.join('  •  '), 80, 398, {
          align: 'center',
          width: w - 160,
          height: 36,
          ellipsis: true,
        });
    }

    // Bottom separator
    doc
      .moveTo(72, 456)
      .lineTo(w - 72, 456)
      .lineWidth(0.75)
      .stroke('#CBD5E1');

    // Verification details (bottom left)
    doc
      .fillColor('#64748B')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('CERTIFICATE ID', 72, 474);
    doc
      .fillColor('#0F172A')
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(certificate.certificateCode, 72, 488);

    doc
      .fillColor('#64748B')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('PUBLIC VERIFICATION LINK', 72, 514);
    doc
      .fillColor('#0D9488')
      .font('Helvetica')
      .fontSize(10)
      .text(verifyUrl, 72, 528, { link: verifyUrl, underline: true, width: w - 260 });

    // QR Code (bottom right)
    const qrSize = 82;
    const qrX = w - 72 - qrSize;
    const qrY = 468;
    doc.rect(qrX - 4, qrY - 4, qrSize + 8, qrSize + 8).fill('#FFFFFF').stroke('#CBD5E1');
    doc.image(qrBuffer, qrX, qrY, { width: qrSize, height: qrSize });
    doc
      .fillColor('#64748B')
      .font('Helvetica')
      .fontSize(7.5)
      .text('Scan to verify', qrX - 6, qrY + qrSize + 6, { width: qrSize + 12, align: 'center' });

    doc.end();
  });
}

module.exports = {
  getVerificationUrl,
  generateCertificatePdfBuffer,
};