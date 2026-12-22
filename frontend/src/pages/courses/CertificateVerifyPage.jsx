import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';

export default function CertificateVerifyPage() {
  const { code } = useParams();
  const navigate = useNavigate();

  const [lookupCode, setLookupCode] = useState(code || '');
  const [loading, setLoading] = useState(Boolean(code));
  const [certificate, setCertificate] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const previewUrlRef = useRef('');

  useEffect(() => {
    setLookupCode(code || '');
    setPreviewOpen(false);
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = '';
      setPreviewUrl('');
    }

    if (!code) {
      setCertificate(null);
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    api
      .verifyCertificate(code)
      .then((res) => {
        if (!cancelled) setCertificate(res.certificate || null);
      })
      .catch((err) => {
        if (!cancelled) {
          setCertificate(null);
          setError(err.message || 'Certificate could not be verified.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [code]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  function handleLookup(e) {
    e.preventDefault();
    const cleaned = lookupCode.trim().toUpperCase();
    if (!cleaned) return;
    navigate(`/verify/${encodeURIComponent(cleaned)}`);
  }

  async function handleDownloadPdf() {
    if (!certificate) return;
    setPdfBusy(true);
    setError('');
    try {
      const blob = await api.getCertificatePdfBlob(certificate.certificateCode, false);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SkillBridge-Certificate-${certificate.certificateCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || 'Could not download PDF.');
    } finally {
      setPdfBusy(false);
    }
  }

  async function handleTogglePreview() {
    if (!certificate) return;
    if (previewOpen) {
      setPreviewOpen(false);
      return;
    }
    if (!previewUrl) {
      setPdfBusy(true);
      setError('');
      try {
        const blob = await api.getCertificatePdfBlob(certificate.certificateCode, true);
        const url = URL.createObjectURL(blob);
        previewUrlRef.current = url;
        setPreviewUrl(url);
      } catch (err) {
        setError(err.message || 'Could not load PDF preview.');
        setPdfBusy(false);
        return;
      } finally {
        setPdfBusy(false);
      }
    }
    setPreviewOpen(true);
  }

  async function handleCopyLink() {
    const shareUrl = `${window.location.origin}/verify/${encodeURIComponent(certificate.certificateCode)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically — copy the URL from your address bar.');
    }
  }

  return (
    <main className="max-w-4xl mx-auto px-4 py-10 space-y-6">
      <div className="text-center space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-600 dark:text-teal-400">
          SkillBridge Public Verification
        </p>
        <h1 className="text-3xl font-bold">Verify Certificate Authenticity</h1>
      </div>

      <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-2 max-w-xl mx-auto">
        <input
          type="text"
          value={lookupCode}
          onChange={(e) => setLookupCode(e.target.value)}
          placeholder="Enter certificate ID (e.g. SB-1A2B-3C4D-5E6F)"
          className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm uppercase"
        />
        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700"
        >
          Verify
        </button>
      </form>

      {loading && (
        <div className="text-center py-10 text-slate-500">Verifying certificate record...</div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 p-6 text-center">
          <p className="font-semibold text-rose-700 dark:text-rose-300">{error}</p>
        </div>
      )}

      {!loading && certificate && (
        <section className="rounded-2xl border-2 border-teal-500/70 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-xs font-bold uppercase tracking-wide">
              ✓ Verified Authentic Credential
            </span>
            <span className="font-mono text-sm font-semibold text-slate-600 dark:text-slate-300">
              {certificate.certificateCode}
            </span>
          </div>

          <div className="space-y-2">
            <p className="text-sm text-slate-500 dark:text-slate-400">Awarded to</p>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-2xl sm:text-3xl font-bold">{certificate.learnerName}</h2>
              {certificate.learnerPublicSlug && (
                <Link
                  to={`/profile/${certificate.learnerPublicSlug}`}
                  className="text-xs font-semibold px-3 py-1 rounded-full border border-teal-400 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                >
                  View Public Profile →
                </Link>
              )}
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              for completing <strong>{certificate.courseTitle}</strong> and passing the timed skill
              assessment.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-slate-200 dark:border-slate-700 py-4 text-sm">
            <div>
              <p className="text-xs uppercase text-slate-500">Assessment Score</p>
              <p className="font-bold text-lg">{certificate.scorePercent}%</p>
            </div>
            <div>
              <p className="text-xs uppercase text-slate-500">Instructor</p>
              <p className="font-semibold mt-1">{certificate.instructorName}</p>
            </div>
            <div>
              <p className="text-xs uppercase text-slate-500">Issued Date</p>
              <p className="font-semibold mt-1">
                {new Date(certificate.issuedAt).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </p>
            </div>
          </div>

          {certificate.skillsAwarded?.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Verified Skills
              </p>
              <div className="flex flex-wrap gap-2">
                {certificate.skillsAwarded.map((skill) => (
                  <span
                    key={skill.slug}
                    className="px-3 py-1 rounded-full bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200 text-xs font-semibold"
                  >
                    ✓ {skill.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleDownloadPdf}
              className="px-5 py-2.5 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700 disabled:opacity-60"
            >
              Download PDF Certificate
            </button>
            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleTogglePreview}
              className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
            >
              {previewOpen ? 'Hide PDF Preview' : 'Preview PDF'}
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {copied ? 'Link Copied!' : 'Copy Verification Link'}
            </button>
          </div>

          {previewOpen && previewUrl && (
            <iframe
              src={previewUrl}
              title={`Certificate ${certificate.certificateCode}`}
              className="w-full h-[540px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white"
            />
          )}
        </section>
      )}
    </main>
  );
}